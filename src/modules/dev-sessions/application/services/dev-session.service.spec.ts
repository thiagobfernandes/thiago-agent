import { Logger } from '@nestjs/common'
import type { DevSessionRuntimePort, DevTurnInputType, DevTurnResultType } from '../../../../shared/agent-kit/application/ports/dev-session-runtime.port.js'
import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { DevTurnOutcomeEnum } from '../../../../shared/agent-kit/domain/dev-turn-outcome.enum.js'
import type { ProjectRepositoryPort } from '../../../project-management/index.js'
import { DevSessionStatusEnum } from '../../domain/enums/dev-session-status.enum.js'
import type { DevWorkspacePort } from '../../domain/ports/dev-workspace.port.js'
import { DevSessionInMemoryRepository } from '../../infrastructure/persistence/dev-session.in-memory.repository.js'
import { DevSessionService } from './dev-session.service.js'

const OWNER = '5511999999999@s.whatsapp.net'
const PROJECTS = [
  { slug: 'contexty', name: 'Contexty', aliases: ['ctx'], workspacePath: '/repo/contexty', account: AgentAccountEnum.PERSONAL },
  { slug: 'zasso', name: 'Zasso', aliases: [], workspacePath: '/repo/zasso', account: AgentAccountEnum.WORK },
  { slug: 'nous', name: 'NOUS', aliases: [], workspacePath: '/repo/nous', account: AgentAccountEnum.PERSONAL },
]
const question = { question: 'Qual banco?', options: [{ label: 'Redis' }, { label: 'Postgres' }], multiSelect: false }

type TurnType = (devTurnInput: DevTurnInputType) => Promise<DevTurnResultType>

const completed = (text: string): DevTurnResultType => ({ outcome: DevTurnOutcomeEnum.COMPLETED, text })
const untilAborted: TurnType = ({ abortController }) =>
  new Promise((resolve) => abortController.signal.addEventListener('abort', () => resolve({ outcome: DevTurnOutcomeEnum.INTERRUPTED })))

function setup(...turns: TurnType[]) {
  vi.stubEnv('AGENT_DEV_SESSIONS_ENABLED', 'true')
  const repository = new DevSessionInMemoryRepository()
  const sent: string[] = []
  const prompts: DevTurnInputType[] = []
  const reply = vi.fn(async (text: string) => {
    sent.push(text)
  })
  const devWorkspace = {
    exists: vi.fn(async () => true),
    prepare: vi.fn(async (_path: string, code: string) => ({ path: `/worktrees/${code}`, branch: `dev/${code}`, uncommittedFiles: 2 })),
    countUncommittedFiles: vi.fn(async () => 3),
  } satisfies DevWorkspacePort
  const runtime = {
    findAccountProblem: (account) => (account === AgentAccountEnum.WORK ? 'sem login de trabalho' : undefined),
    runTurn: async (devTurnInput) => {
      prompts.push(devTurnInput)
      await devTurnInput.onSession('claude-1')
      return (turns.shift() ?? (async () => completed('feito')))(devTurnInput)
    },
  } satisfies DevSessionRuntimePort
  const projectRepository = { findAllActive: async () => PROJECTS } as unknown as ProjectRepositoryPort
  const build = () => new DevSessionService(repository, devWorkspace, runtime, projectRepository)
  let service = build()
  let nextId = 0
  const say = (text: string, change: { messageId?: string; quotedText?: string } = {}) =>
    service.handle({ messageId: `m${nextId++}`, ownerId: OWNER, text, reply, ...change })
  return { repository, sent, prompts, reply, devWorkspace, say, restart: () => (service = build()) }
}

describe('DevSessionService', () => {
  beforeEach(() => vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined))
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('should leave every message to James while the feature is off', async () => {
    const { say, sent } = setup()
    vi.stubEnv('AGENT_DEV_SESSIONS_ENABLED', '')
    const off = setup()
    vi.stubEnv('AGENT_DEV_SESSIONS_ENABLED', 'false')
    off.restart()

    expect(await off.say('abre sessão no contexty')).toBe(false)
    expect(off.sent).toEqual([])
    expect(await say('oi')).toBe(false)
    expect(sent).toEqual([])
  })

  it('should open in its own worktree and keep one conversation across messages', async () => {
    const { say, sent, prompts, devWorkspace } = setup()

    expect(await say('abre sessão no ctx')).toBe(true)
    expect(devWorkspace.prepare).toHaveBeenCalledWith('/repo/contexty', expect.stringMatching(/^[0-9a-f]{8}$/))
    expect(sent[0]).toContain('2 arquivo(s) sem commit')
    await say('arruma o login')
    await vi.waitFor(() => expect(sent).toHaveLength(2))
    await say('agora os testes')
    await vi.waitFor(() => expect(sent).toHaveLength(3))

    expect(prompts.map(({ prompt, sessionId }) => [prompt, sessionId])).toEqual([
      ['arruma o login', undefined],
      ['agora os testes', 'claude-1'],
    ])
  })

  it('should start right away when the opening message brings the instruction', async () => {
    const { say, prompts } = setup()
    await say('abre sessão no contexty: arruma o login')
    await vi.waitFor(() => expect(prompts[0]?.prompt).toBe('arruma o login'))
  })

  it.each([
    ['abre sessão no foguete', 'Não achei o projeto "foguete"'],
    ['abre sessão no zasso', 'sem login de trabalho'],
  ])('should refuse "%s" and say why', async (text, expected) => {
    const { say, sent, repository } = setup()
    expect(await say(text)).toBe(true)
    expect(sent).toEqual([expect.stringContaining(expected)])
    expect(repository.rows).toEqual([])
  })

  it('should say the session could not be prepared instead of going silent', async () => {
    const { say, sent, devWorkspace } = setup()
    devWorkspace.prepare.mockRejectedValueOnce(new Error('git'))
    await say('abre sessão no contexty')
    expect(sent).toEqual([expect.stringContaining('Não consegui preparar')])
  })

  it('should ask a question, wait for the next message and hand over the chosen label', async () => {
    const { say, sent } = setup(async ({ askQuestion }) => completed(`usei ${await askQuestion(question)}`))
    await say('abre sessão no contexty: escolhe o banco')
    await vi.waitFor(() => expect(sent.at(-1)).toContain('Qual banco?'))
    await say('2')
    await vi.waitFor(() => expect(sent.at(-1)).toBe('usei Postgres'))
  })

  it('should ask parallel permissions one at a time so one "sim" allows one command', async () => {
    const { say, sent } = setup(async ({ askPermission }) => {
      const answers = await Promise.all(['git push', 'rm -rf /'].map((summary) => askPermission({ toolName: 'Bash', summary })))
      return completed(answers.map(({ allowed }) => allowed).join(','))
    })
    await say('abre sessão no contexty: publica')
    await vi.waitFor(() => expect(sent.at(-1)).toContain('git push'))
    expect(sent.join()).not.toContain('rm -rf')
    await say('sim')
    await vi.waitFor(() => expect(sent.at(-1)).toContain('rm -rf /'))
    await say('não, deixa')
    await vi.waitFor(() => expect(sent.at(-1)).toBe('true,false'))
  })

  it('should never take a "sim" sent before the question as the answer to it', async () => {
    let ask: () => void = () => undefined
    const { say, sent } = setup(async ({ askPermission }) => {
      await new Promise<void>((resolve) => (ask = resolve))
      return completed(String((await askPermission({ toolName: 'Bash', summary: 'git push' })).allowed))
    })
    await say('abre sessão no contexty: publica')
    await say('sim')
    ask()
    await vi.waitFor(() => expect(sent.at(-1)).toContain('git push'))
    await say('não')
    await vi.waitFor(() => expect(sent).toContain('false'))
  })

  it('should queue messages sent during a turn and run them together next', async () => {
    let finish: () => void = () => undefined
    const { say, sent, prompts } = setup(async () => {
      await new Promise<void>((resolve) => (finish = resolve))
      return completed('primeira')
    })
    await say('abre sessão no contexty: um')
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    await say('dois')
    await say('três')
    expect(sent.filter((text) => text.startsWith('Anotado'))).toHaveLength(2)
    finish()
    await vi.waitFor(() => expect(prompts[1]?.prompt).toBe('dois\n\ntrês'))
    expect(prompts[1].sessionId).toBe('claude-1')
  })

  it('should stop the turn, drop the queue and accept a new request', async () => {
    const { say, sent, prompts } = setup(untilAborted)
    await say('abre sessão no contexty: um')
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    await say('dois')
    await say('para')
    await vi.waitFor(() => expect(sent.at(-1)).toContain('Descartei 1'))
    expect(prompts).toHaveLength(1)
    await say('três')
    await vi.waitFor(() => expect(prompts.at(-1)?.prompt).toBe('três'))
  })

  it('should release a pending question as not authorized when the owner closes the session', async () => {
    const answers: boolean[] = []
    const { say, sent, repository, prompts } = setup(async ({ askPermission }) => {
      answers.push((await askPermission({ toolName: 'Bash', summary: 'git push' })).allowed)
      return { outcome: DevTurnOutcomeEnum.INTERRUPTED }
    })
    await say('abre sessão no contexty: publica')
    await vi.waitFor(() => expect(sent.at(-1)).toContain('git push'))
    await say('fecha sessão')
    await vi.waitFor(() => expect(answers).toEqual([false]))
    expect(prompts[0].abortController.signal.aborted).toBe(true)
    expect(repository.rows[0].status).toBe(DevSessionStatusEnum.CLOSED)
    expect(sent.join()).toContain('3 arquivo(s) sem commit')
    expect(await say('oi James')).toBe(false)
  })

  it('should resume the closed session with the same conversation', async () => {
    const { say, sent, prompts, repository } = setup()
    await say('abre sessão no contexty: um')
    await vi.waitFor(() => expect(sent.at(-1)).toBe('feito'))
    await say('fecha sessão')
    await say('retoma sessão no contexty: dois')
    await vi.waitFor(() => expect(prompts).toHaveLength(2))
    expect(prompts[1]).toMatchObject({ prompt: 'dois', sessionId: 'claude-1' })
    expect(repository.rows).toHaveLength(1)
  })

  it('should not switch projects under a running turn', async () => {
    const { say, sent, prompts, repository } = setup(untilAborted)
    await say('abre sessão no contexty: um')
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    await say('abre sessão no nous')
    expect(sent.at(-1)).toContain('ainda está trabalhando')
    expect(repository.rows).toHaveLength(1)
    await say('fecha sessão')
    await say('abre sessão no nous')
    await vi.waitFor(() => expect(repository.rows.filter(({ running }) => running)).toEqual([]))
    expect((await repository.findLatest(OWNER))?.projectSlug).toBe('nous')
  })

  it('should tell the owner and the model when a restart cut the previous turn', async () => {
    const { say, sent, prompts, restart } = setup(untilAborted)
    await say('abre sessão no contexty: um')
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    restart()
    await say('e aí?')
    await vi.waitFor(() => expect(prompts).toHaveLength(2))
    expect(sent.join()).toContain('reiniciou no meio')
    expect(prompts[1]).toMatchObject({ prompt: expect.stringMatching(/reiniciou[\s\S]*e aí\?$/), sessionId: 'claude-1' })
  })

  it('should run a redelivered message only once, including the opening one', async () => {
    const { say, sent, prompts } = setup()
    await say('abre sessão no contexty: um', { messageId: 'same' })
    await vi.waitFor(() => expect(sent.at(-1)).toBe('feito'))
    expect(await say('abre sessão no contexty: um', { messageId: 'same' })).toBe(true)
    await say('dois', { messageId: 'other' })
    await vi.waitFor(() => expect(prompts).toHaveLength(2))
    expect(await say('dois', { messageId: 'other' })).toBe(true)
    expect(prompts).toHaveLength(2)
  })

  it('should leave demand commands and calls to James alone with a session open', async () => {
    const { say, prompts } = setup()
    await say('abre sessão no contexty')
    expect(await say('James, status geral')).toBe(false)
    expect(await say('aprovo NOU-12')).toBe(false)
    expect(await say('pode', { quotedText: '[NOU-12] Plano' })).toBe(false)
    expect(prompts).toEqual([])
  })

  it('should survive a failed turn and hide secrets from the reply', async () => {
    const { say, sent, repository } = setup(
      async () => {
        throw new Error('boom')
      },
      async () => completed('usei password=abc123'),
    )
    await say('abre sessão no contexty: um')
    await vi.waitFor(() => expect(sent.at(-1)).toContain('Deu um erro'))
    expect(repository.rows[0].running).toBe(false)
    await say('continua')
    await vi.waitFor(() => expect(sent.at(-1)).toContain('[redacted]'))
    expect(sent.join()).not.toContain('abc123')
  })

  it('should retry a reply that failed to send', async () => {
    vi.useFakeTimers()
    const { say, sent, reply } = setup()
    await say('abre sessão no contexty')
    reply.mockRejectedValueOnce(new Error('offline'))
    await say('um')
    await vi.advanceTimersByTimeAsync(2_500)
    expect(sent.at(-1)).toBe('feito')
  })

  it('should show signs of life in a long turn but not while waiting for the owner', async () => {
    vi.useFakeTimers()
    const { say, sent } = setup(async ({ onTool, askQuestion }) => {
      onTool('Bash')
      await new Promise((resolve) => setTimeout(resolve, 4 * 60_000))
      return completed(await askQuestion(question))
    })
    await say('abre sessão no contexty: um')
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    expect(sent.filter((text) => text.startsWith('⏳'))).toEqual(['⏳ Trabalhando há 3 min, 1 ação(ões), última: Bash.'])
    await say('status da sessão')
    expect(sent.at(-1)).toContain('Esperando a sua resposta')
  })
})

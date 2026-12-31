import { query } from '@anthropic-ai/claude-agent-sdk'
import type { CanUseTool, Options } from '@anthropic-ai/claude-agent-sdk'
import type { DevTurnInputType } from '../application/ports/dev-session-runtime.port.js'
import { AgentAccountEnum } from '../domain/agent-account.enum.js'
import { DevTurnOutcomeEnum } from '../domain/dev-turn-outcome.enum.js'
import { ClaudeDevSessionRuntime, summarizeToolInput } from './claude-dev-session.runtime.js'

vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: vi.fn(), USAGE_LIMIT_ERROR_PREFIXES: ["You've hit your"] }))

const init = { type: 'system', subtype: 'init', session_id: 'claude-1' }
const text = (value: string) => ({ type: 'text', text: value })
const assistant = (...content: unknown[]) => ({ type: 'assistant', parent_tool_use_id: null, message: { content } })
const success = { type: 'result', subtype: 'success', is_error: false, result: 'Pronto.' }

function mockStream(messages: unknown[], failure?: Error) {
  vi.mocked(query).mockReturnValue(
    (async function* () {
      yield* messages
      if (failure) throw failure
    })() as unknown as ReturnType<typeof query>,
  )
}

function buildInput(change: Partial<DevTurnInputType> = {}) {
  return {
    prompt: 'oi',
    workspacePath: '/repo',
    account: AgentAccountEnum.PERSONAL,
    abortController: new AbortController(),
    onSession: vi.fn(async () => undefined),
    onProgress: vi.fn(async () => undefined),
    onTool: vi.fn(),
    askQuestion: vi.fn(async () => 'Postgres'),
    askPermission: vi.fn(async () => ({ allowed: true })),
    ...change,
  } satisfies DevTurnInputType
}

async function runAndReadOptions(change: Partial<DevTurnInputType> = {}): Promise<Options> {
  mockStream([init, success])
  await new ClaudeDevSessionRuntime().runTurn(buildInput(change))
  return vi.mocked(query).mock.lastCall![0].options!
}

const permissionContext = { signal: new AbortController().signal, toolUseID: 't' } as unknown as Parameters<CanUseTool>[2]

describe('ClaudeDevSessionRuntime', () => {
  beforeEach(() => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'true')
    vi.stubEnv('AGENT_ROOT_ACCESS', '')
    vi.stubEnv('AGENT_WORK_CLAUDE_CONFIG_DIR', '')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.mocked(query).mockReset()
  })

  it('should resume the conversation in the session folder without personal connectors', async () => {
    const options = await runAndReadOptions({ sessionId: 'claude-0' })
    expect(options).toMatchObject({ resume: 'claude-0', cwd: '/repo', strictMcpConfig: true, permissionMode: 'bypassPermissions' })
    expect(options.settingSources).not.toContain('user')
  })

  it('should ask before commands when full access is off', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'false')
    const options = await runAndReadOptions()
    expect(options.permissionMode).toBe('acceptEdits')
    expect(options.allowDangerouslySkipPermissions).toBeUndefined()
  })

  it('should drop only the destructive command approval with root access', async () => {
    const guarded = (await runAndReadOptions()).hooks!.PreToolUse!.length
    vi.stubEnv('AGENT_ROOT_ACCESS', 'true')
    expect((await runAndReadOptions()).hooks!.PreToolUse).toHaveLength(guarded - 1)
  })

  it('should send text before a tool as progress and the last text as the answer', async () => {
    mockStream([
      init,
      assistant(text('Vou olhar o login.')),
      assistant({ type: 'tool_use', name: 'Read' }),
      { ...assistant(text('interno')), parent_tool_use_id: 'sub' },
      assistant(text('Pronto.')),
      success,
    ])
    const input = buildInput()

    expect(await new ClaudeDevSessionRuntime().runTurn(input)).toEqual({ outcome: DevTurnOutcomeEnum.COMPLETED, text: 'Pronto.' })
    expect(input.onSession).toHaveBeenCalledWith('claude-1')
    expect(vi.mocked(input.onProgress).mock.calls).toEqual([['Vou olhar o login.']])
    expect(vi.mocked(input.onTool).mock.calls).toEqual([['Read']])
  })

  it('should answer each question of the tool separately', async () => {
    const input = buildInput()
    const { canUseTool } = await runAndReadOptions(input)
    const questions = ['Banco?', 'Cache?'].map((question) => ({ question, options: [{ label: 'Postgres' }] }))

    expect(await canUseTool!('AskUserQuestion', { questions }, permissionContext)).toEqual({
      behavior: 'allow',
      updatedInput: { questions, answers: { 'Banco?': 'Postgres', 'Cache?': 'Postgres' } },
    })
    expect(input.askPermission).not.toHaveBeenCalled()
  })

  it('should deny the tool with the words of the owner', async () => {
    const askPermission = vi.fn(async () => ({ allowed: false, message: 'faz só o commit' }))
    const { canUseTool } = await runAndReadOptions({ askPermission })

    expect(await canUseTool!('Bash', { command: 'git push' }, permissionContext)).toEqual({ behavior: 'deny', message: 'faz só o commit' })
    expect(askPermission).toHaveBeenCalledWith({ toolName: 'Bash', summary: 'git push', reason: undefined })
  })

  it.each([
    ['limit', [{ type: 'result', subtype: 'error_max_budget_usd', is_error: true }], DevTurnOutcomeEnum.LIMIT_REACHED],
    ['quota', [{ type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } }], DevTurnOutcomeEnum.QUOTA_EXHAUSTED],
    ['execution error', [{ type: 'result', subtype: 'error_during_execution', is_error: true }], DevTurnOutcomeEnum.FAILED],
  ])('should report %s even though the SDK throws afterwards', async (_name, messages, outcome) => {
    mockStream(messages, new Error('exit 1'))
    expect((await new ClaudeDevSessionRuntime().runTurn(buildInput())).outcome).toBe(outcome)
  })

  it('should report an interruption instead of an error when the owner stops the turn', async () => {
    const abortController = new AbortController()
    abortController.abort()
    mockStream([init], new Error('aborted'))
    expect((await new ClaudeDevSessionRuntime().runTurn(buildInput({ abortController }))).outcome).toBe(DevTurnOutcomeEnum.INTERRUPTED)
  })

  it('should let an unexpected failure through', async () => {
    mockStream([init], new Error('spawn failed'))
    await expect(new ClaudeDevSessionRuntime().runTurn(buildInput())).rejects.toThrow('spawn failed')
  })

  it('should refuse the work account while its login does not exist', () => {
    expect(new ClaudeDevSessionRuntime().findAccountProblem(AgentAccountEnum.WORK)).toContain('conta de trabalho')
    expect(new ClaudeDevSessionRuntime().findAccountProblem(AgentAccountEnum.PERSONAL)).toBeUndefined()
  })
})

describe('summarizeToolInput', () => {
  it('should say how much of a long command is missing', () => {
    expect(summarizeToolInput({ command: 'x'.repeat(1600) })).toContain('faltam 100 caracteres')
  })
})

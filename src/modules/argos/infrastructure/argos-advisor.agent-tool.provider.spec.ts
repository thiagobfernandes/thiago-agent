import { AgentToolProviderRegistry } from '../../../shared/agent-kit/application/services/agent-tool-provider.registry.js'
import { AgentAccountEnum } from '../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import type { OutboxService } from '../../../shared/outbox/index.js'
import type { ArgosAdvisorService } from '../application/services/argos-advisor.service.js'
import { ArgosAdvisorAgentToolProvider } from './argos-advisor.agent-tool.provider.js'

const approvedCorrelation = { taskId: 't1', trelloCardId: 'c1', projectId: 'p1', policy: { approved: true } } as never

function build(advise = vi.fn(async () => ({ resolved: [{ question: 'Fila?', answer: 'Fila A.', evidence: ['queue.ts:1'] }], pending: [], costUsd: 0 }))) {
  const enqueue = vi.fn(async () => undefined)
  const provider = new ArgosAdvisorAgentToolProvider(
    new AgentToolProviderRegistry(),
    { advise } as unknown as ArgosAdvisorService,
    { enqueue } as unknown as OutboxService,
  )
  const tools = (agentRole: AgentRoleEnum, correlation = approvedCorrelation) =>
    provider.buildTools({ agentName: 'developer', agentRole, workspacePath: '/w', account: AgentAccountEnum.PERSONAL, correlation, canRead: true })
  return { advise, enqueue, tools }
}

describe('ArgosAdvisorAgentToolProvider', () => {
  beforeEach(() => {
    vi.stubEnv('ARGOS_ADVISOR_ENABLED', 'true')
    vi.stubEnv('ARGOS_ADVISOR_TOOL', 'true')
    vi.stubEnv('ARGOS_ADVISOR_TOOL_MAX_CALLS', '1')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('should answer with evidence, notify the owner and respect the call limit when a developer asks', async () => {
    const { advise, enqueue, tools } = build()
    const [tool] = tools(AgentRoleEnum.DEVELOPER)

    const first = await tool.handle({ pergunta: 'Uso a fila A ou B?' })
    const second = await tool.handle({ pergunta: 'E a fila C?' })

    expect(first).toContain('RESPOSTA DO ARGOS: Fila A.')
    expect(second).toContain('limite')
    expect(advise).toHaveBeenCalledTimes(1)
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ target: 'owner' }))
  })

  it.each([
    ['the role does not ask', AgentRoleEnum.CONVERSATIONAL, approvedCorrelation],
    ['the task is not approved', AgentRoleEnum.DEVELOPER, { taskId: 't1', trelloCardId: 'c1' } as never],
  ])('should offer no tool when %s', (_reason, agentRole, correlation) => {
    expect(build().tools(agentRole, correlation)).toEqual([])
  })

  it('should offer no tool when the flag is off', () => {
    vi.stubEnv('ARGOS_ADVISOR_TOOL', 'false')

    expect(build().tools(AgentRoleEnum.DEVELOPER)).toEqual([])
  })
})

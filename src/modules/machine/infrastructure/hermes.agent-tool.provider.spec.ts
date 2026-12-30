import { AgentToolProviderRegistry } from '../../../shared/agent-kit/application/services/agent-tool-provider.registry.js'
import { AgentAccountEnum } from '../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import type { OutboxService } from '../../../shared/outbox/index.js'
import type { TeamMachineContextType, TeamMachineService } from '../application/services/team-machine.service.js'
import { HermesAgentToolProvider } from './hermes.agent-tool.provider.js'

function buildProvider() {
  const registry = new AgentToolProviderRegistry()
  const contexts: TeamMachineContextType[] = []
  const teamMachine = {
    buildAgentTool: vi.fn((teamMachineContext: TeamMachineContextType, requestedBy: string) => {
      contexts.push(teamMachineContext)
      return { name: 'pedir_ao_hermes', description: requestedBy, input: {}, handle: async () => 'ok' }
    }),
  }
  const outbox = { enqueue: vi.fn(async () => undefined) }
  const provider = new HermesAgentToolProvider(registry, teamMachine as unknown as TeamMachineService, outbox as unknown as OutboxService)
  provider.onModuleInit()
  return { registry, teamMachine, outbox, contexts }
}

const request = {
  agentName: 'study-guide',
  agentRole: AgentRoleEnum.STUDY_GUIDE,
  workspacePath: '/repo/library',
  account: AgentAccountEnum.PERSONAL,
  correlation: { requestId: 'r1' },
  canRead: false,
}

describe('HermesAgentToolProvider', () => {
  it('should offer the Hermes tool to any agent, in its folder and account, once registered', () => {
    const { registry, contexts } = buildProvider()

    const tools = registry.buildTools(request)

    expect(tools.map((agentCustomTool) => agentCustomTool.name)).toEqual(['pedir_ao_hermes'])
    expect(contexts[0]).toMatchObject({ workspacePath: '/repo/library', account: AgentAccountEnum.PERSONAL, correlation: { requestId: 'r1' } })
  })

  it('should tell the owner only when the request finishes', async () => {
    const { registry, contexts, outbox } = buildProvider()
    registry.buildTools(request)

    await contexts[0].onNotice({ requestedBy: 'study-guide', commands: ['cat /etc/hosts'] })
    await contexts[0].onNotice({ requestedBy: 'study-guide', commands: ['cat /etc/hosts'], success: true })

    expect(outbox.enqueue).toHaveBeenCalledTimes(1)
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ target: 'owner', operation: 'message', payload: { text: expect.stringContaining('a pedido de study-guide') } }),
    )
  })
})

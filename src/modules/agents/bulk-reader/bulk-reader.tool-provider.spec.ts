import { AgentToolProviderRegistry } from '../../../shared/agent-kit/application/services/agent-tool-provider.registry.js'
import { AgentAccountEnum } from '../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import type { BulkReaderAgent } from './bulk-reader.agent.js'
import { BulkReaderToolProvider } from './bulk-reader.tool-provider.js'

const request = {
  agentName: 'supervisor',
  agentRole: AgentRoleEnum.SUPERVISOR,
  workspacePath: '/work/orb-001',
  account: AgentAccountEnum.WORK,
  correlation: { taskId: 'execution-1' },
  canRead: true,
}

function buildProvider() {
  const registry = new AgentToolProviderRegistry()
  const reader = {
    execute: vi.fn(async () => ({
      output: { answer: 'A validação fica no serviço.', references: [{ file: 'src/order.service.ts', line: 42, endLine: 60, note: 'validateOrder' }] },
    })),
  }
  const provider = new BulkReaderToolProvider(registry, reader as unknown as BulkReaderAgent)
  provider.onModuleInit()
  return { registry, reader }
}

describe('BulkReaderToolProvider', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('should offer nothing when the delegation flag is off', () => {
    vi.stubEnv('AGENT_BULK_READER_DELEGATE', 'false')

    expect(buildProvider().registry.buildTools(request)).toEqual([])
  })

  it('should offer nothing to an agent that cannot read', () => {
    vi.stubEnv('AGENT_BULK_READER_DELEGATE', 'true')

    expect(buildProvider().registry.buildTools({ ...request, canRead: false })).toEqual([])
  })

  it('should answer with file and line, in the asking agent folder and account, when the flag is on', async () => {
    vi.stubEnv('AGENT_BULK_READER_DELEGATE', 'true')
    const { registry, reader } = buildProvider()
    const [tool] = registry.buildTools(request)

    const answer = await (tool.handle({ pergunta: 'onde fica a validação do pedido?', arquivos: ['src'] } as never) as Promise<string>)

    expect(tool.name).toBe('ler_com_leitor')
    expect(answer).toContain('src/order.service.ts:42-60 — validateOrder')
    expect(answer).toContain('Leia o trecho citado antes de editar')
    expect(reader.execute).toHaveBeenCalledWith(
      { requestedBy: 'supervisor', question: 'onde fica a validação do pedido?', paths: ['src'] },
      { taskId: 'execution-1', workspacePath: '/work/orb-001', account: AgentAccountEnum.WORK },
    )
  })
})

import type { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import { MachineOperatorAgent } from './machine-operator.agent.js'

describe('MachineOperatorAgent', () => {
  it('should run unrestricted with the owner message and only the latest turns when executed', async () => {
    const run = vi.fn(async (..._runArguments: unknown[]) => ({ output: 'Feito.' }))
    const machineOperatorAgent = new MachineOperatorAgent({ run } as unknown as AgentRuntimePort)
    const history = Array.from({ length: 8 }, (_, index) => ({ fromRequester: index % 2 === 0, text: `turno ${index}` }))

    await machineOperatorAgent.execute({ instruction: 'Rodar trello:sync do nexus-ops', originalMessage: 'roda você pô', history })

    const [definition, input] = run.mock.calls[0] as [object, { prompt: string }]
    expect(definition).toMatchObject({ role: AgentRoleEnum.MACHINE_OPERATOR, unrestricted: true })
    expect(input.prompt).toContain('Mensagem do dono:\nroda você pô')
    expect(input.prompt).toContain('Rodar trello:sync do nexus-ops')
    expect(input.prompt).toContain('turno 7')
    expect(input.prompt).not.toContain('turno 1')
  })
})

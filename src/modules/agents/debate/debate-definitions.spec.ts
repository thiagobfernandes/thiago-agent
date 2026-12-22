import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import { buildDebateOpinionDefinition } from './debate-opinion.definition.js'
import { DebatePerspectiveEnum } from './debate-perspective.enum.js'
import { DebateSynthesisDefinition } from './debate-synthesis.definition.js'

describe('debate definitions', () => {
  it.each([
    [DebatePerspectiveEnum.ARCHITECTURE, AgentRoleEnum.SUPERVISOR],
    [DebatePerspectiveEnum.IMPLEMENTATION, AgentRoleEnum.DEVELOPER],
    [DebatePerspectiveEnum.RISK, AgentRoleEnum.REVIEWER],
  ])('should give the %s participant the %s role and no tools', (perspective, role) => {
    const definition = buildDebateOpinionDefinition(perspective)

    expect(definition).toMatchObject({ role, allowedTools: [], maxTurns: 1 })
    expect(definition.mcpServers).toBeUndefined()
    expect(definition.customTools).toBeUndefined()
  })

  it('should let the synthesis run as the supervisor without tools', () => {
    expect(DebateSynthesisDefinition).toMatchObject({ role: AgentRoleEnum.SUPERVISOR, allowedTools: [], maxTurns: 1 })
  })
})

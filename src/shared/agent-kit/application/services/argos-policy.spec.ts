import { AgentRoleEnum } from '../../domain/agent-role.enum.js'
import { AgentPermissionModeEnum } from '../../domain/agent-permission-mode.enum.js'
import { AgentToolNameEnum } from '../../domain/agent-tool.js'
import { applyPolicy } from './policy-engine.js'

const definition = {
  name: 'argos',
  role: AgentRoleEnum.ARGOS,
  systemPrompt: 'x',
  allowedTools: [AgentToolNameEnum.BASH],
  permissionMode: AgentPermissionModeEnum.DONT_ASK,
  maxTurns: 2,
  unrestricted: true,
}

describe('Argos policy', () => {
  it('has no tools and no unrestricted access, even with full access on', () => {
    expect(applyPolicy(definition, {}, undefined, true)).toMatchObject({ allowedTools: [], customTools: [], mcpServers: [], skills: [], unrestricted: false })
  })

  it('refuses to run inside a project task', () => {
    expect(() => applyPolicy(definition, { projectId: 'p1' }, undefined, true)).toThrow('Argos')
  })
})

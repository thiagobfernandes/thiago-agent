import { AgentRoleEnum } from '../../domain/agent-role.enum.js'
import { AgentPermissionModeEnum } from '../../domain/agent-permission-mode.enum.js'
import type { ExecutionPolicy } from '../../domain/operation-policy.js'
import { AgentToolNameEnum, WORKSPACE_READ_TOOLS, type AgentToolRuleType } from '../../domain/agent-tool.js'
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

  it('should only read inside an approved task when it is the task advisor', () => {
    const advisor = { ...definition, taskAdvisor: true, allowedTools: ['Read(./**)', 'Read(//home/x/**)', 'Bash', 'Write(./**)'] as AgentToolRuleType[] }
    const policy = { approved: true, professional: false, confidential: false } as ExecutionPolicy
    const scope = { projectId: 'p1', taskId: 't1', trelloCardId: 'c1', policy }

    expect(applyPolicy(advisor, scope, 't1', true)).toMatchObject({ allowedTools: ['Read(./**)', 'Read(//home/x/**)'], unrestricted: false })
    expect(applyPolicy(advisor, { ...scope, policy: { ...policy, professional: true } }, 't1').allowedTools).toEqual([...WORKSPACE_READ_TOOLS])
    expect(() => applyPolicy(advisor, { ...scope, policy: { ...policy, approved: false } }, 't1')).toThrow('Consulta exige')
  })

  it('refuses to run inside a project task', () => {
    expect(() => applyPolicy(definition, { projectId: 'p1' }, undefined, true)).toThrow('Argos')
  })
})

import { AgentDefinitionType } from '../../domain/agent-definition.type.js'
import { AgentMcpServerEnum } from '../../domain/agent-mcp-server.js'
import { AgentPermissionModeEnum } from '../../domain/agent-permission-mode.enum.js'
import { AgentRoleEnum } from '../../domain/agent-role.enum.js'
import { AgentKnowledgePort } from '../ports/agent-knowledge.port.js'
import { AgentContextComposerService } from './agent-context-composer.service.js'

const definition: AgentDefinitionType = {
  name: 'developer',
  role: AgentRoleEnum.DEVELOPER,
  systemPrompt: 'Você é o Developer.',
  allowedTools: [],
  permissionMode: AgentPermissionModeEnum.DONT_ASK,
  maxTurns: 1,
}

function buildComposer() {
  const findManyByIds = vi.fn(async (knowledgeIds: readonly string[]) => knowledgeIds.map((id) => ({ id, content: `conteúdo de ${id}` })))
  return { findManyByIds, agentContextComposer: new AgentContextComposerService({ findManyByIds } satisfies AgentKnowledgePort) }
}

describe('AgentContextComposerService', () => {
  it('should keep the agent instructions first and append the declared knowledge in order', async () => {
    const { agentContextComposer } = buildComposer()

    const systemPrompt = await agentContextComposer.composeSystemPrompt({ ...definition, knowledge: ['global/security', 'skills/debugging'] })

    expect(systemPrompt.startsWith('Você é o Developer.\n\nConhecimento complementar:')).toBe(true)
    expect(systemPrompt).toContain('<knowledge id="global/security">\nconteúdo de global/security\n</knowledge>')
    expect(systemPrompt.indexOf('global/security')).toBeLessThan(systemPrompt.indexOf('skills/debugging'))
  })

  it('lists only skills for this role and MCPs that are configured', async () => {
    const { agentContextComposer } = buildComposer()
    const systemPrompt = await agentContextComposer.composeSystemPrompt(
      {
        ...definition,
        skills: ['systematic-debugging'],
        mcpServers: [{ server: AgentMcpServerEnum.CONTEXT7 }, { server: AgentMcpServerEnum.FORGEJO }],
      },
      ['context7', 'postgres'],
    )
    expect(systemPrompt).toContain('systematic-debugging')
    expect(systemPrompt).toContain('context7')
    expect(systemPrompt).not.toMatch(/forgejo|postgres/)
  })

  it.each([undefined, []])('should return the instructions unchanged without reading the library when knowledge is %s', async (knowledge) => {
    const { agentContextComposer, findManyByIds } = buildComposer()

    const systemPrompt = await agentContextComposer.composeSystemPrompt({ ...definition, knowledge })

    expect(systemPrompt).toBe('Você é o Developer.')
    expect(findManyByIds).not.toHaveBeenCalled()
  })
})

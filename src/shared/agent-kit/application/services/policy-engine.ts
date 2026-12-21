import { TBFERNANDES_PROGRESS_TOOLS, TBFERNANDES_TOOLS } from '../../domain/agent-mcp-server.js'
import { AgentRoleEnum as Role } from '../../domain/agent-role.enum.js'
import type { AgentDefinitionType } from '../../domain/agent-definition.type.js'
import { AgentToolNameEnum as Tool, WORKSPACE_READ_TOOLS } from '../../domain/agent-tool.js'
import { policies, Operation } from '../../domain/operation-policy.js'
import type { CorrelationContextType } from '../../../observability/context/correlation-context.js'

export function applyPolicy<T>(definition: AgentDefinitionType<T>, scope: CorrelationContextType, taskId?: string): AgentDefinitionType<T> {
  const { role, allowedTools } = definition
  const writes =
    role === Role.DOCUMENTATION || allowedTools.some((tool) => /^(Write|Edit)(\(|$)/.test(tool) || (role === Role.DEVELOPER && tool.startsWith('Bash')))
  if ((writes || scope.projectId || scope.policy) && (!scope.projectId || !scope.trelloCardId || !taskId || taskId !== scope.taskId))
    throw new Error('Escrita exige execução com projeto e cartão Trello confirmados')
  if (!scope.projectId) {
    const grants: readonly string[] = role === Role.LEARNING_PATH_ARCHITECT ? TBFERNANDES_TOOLS : role === Role.STUDY_GUIDE ? TBFERNANDES_PROGRESS_TOOLS : []
    if (
      definition.mcpServers?.some((access) => access.server === 'tbfernandes' && (!access.tools?.length || access.tools.some((name) => !grants.includes(name))))
    )
      throw Error('Ferramenta TBFernandes fora das permissões do agente')
    return definition
  }
  if (!scope.projectAgents?.includes(role) || !scope.policy?.approved) throw new Error('Agente fora do escopo deste projeto')
  const policy = scope.policy
  const rules = policies[policy.operation]
  const technicalRead = policy.operation === Operation.Audit || policy.operation === Operation.Review
  const scoped = {
    ...definition,
    systemPrompt:
      technicalRead && role === Role.DEVELOPER
        ? 'Faça a análise técnica solicitada somente com as leituras disponíveis. Consulte repository_audit se disponível. Informe no resumo as evidências e limitações. Deixe changedFiles vazio.'
        : definition.systemPrompt,
    mcpServers: definition.mcpServers?.filter((server) => server.server === 'context7' && !policy.confidential),
    customTools: scope.projectTools?.[role] ?? [],
    skills: [],
  }
  if (![Role.DEVELOPER, Role.SUPERVISOR, Role.REVIEWER, Role.DOCUMENTATION, Role.FINALIZER].includes(role))
    throw Error('Etapa incompatível com tarefa de projeto')
  if (role === Role.FINALIZER || rules.access === 'none') return { ...scoped, allowedTools: [], mcpServers: [] }
  if (rules.access === 'public') return { ...scoped, allowedTools: role === Role.DEVELOPER ? [Tool.WEB_SEARCH, Tool.WEB_FETCH] : [], mcpServers: [] }
  if (rules.access === 'read' || role === Role.SUPERVISOR || role === Role.REVIEWER)
    return { ...scoped, allowedTools: WORKSPACE_READ_TOOLS, mcpServers: policy.operation === Operation.Audit ? [] : scoped.mcpServers }
  if (rules.access === 'docs' || role === Role.DOCUMENTATION)
    return { ...scoped, allowedTools: [...WORKSPACE_READ_TOOLS, 'Edit(./**/*.md)', 'Write(./**/*.md)'] }
  if (role !== Role.DEVELOPER) throw Error('Papel sem permissão operacional')
  return {
    ...scoped,
    allowedTools: [...WORKSPACE_READ_TOOLS, 'Edit(./**)', 'Write(./**)', ...definition.allowedTools.filter((t) => t.startsWith('Bash(npm '))],
    skills: definition.skills,
  }
}

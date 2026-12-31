import { TBFERNANDES_PROGRESS_TOOLS, TBFERNANDES_TOOLS } from '../../domain/agent-mcp-server.js'
import { AgentRoleEnum as Role, UNRESTRICTED_ROLES } from '../../domain/agent-role.enum.js'
import type { AgentDefinitionType } from '../../domain/agent-definition.type.js'
import { AgentToolNameEnum as Tool, WORKSPACE_READ_TOOLS, type AgentToolRuleType } from '../../domain/agent-tool.js'
import { policies, Operation, VALIDATION_WRITE_DIRS } from '../../domain/operation-policy.js'
import type { CorrelationContextType } from '../../../observability/context/correlation-context.js'

// Acesso total (AGENT_FULL_ACCESS, decisão do dono em 22/12/2026): numa tarefa de projeto aprovada, o Developer e a
// Documentation recebem todas as ferramentas, qualquer que seja a operação. Projeto, cartão, aprovação e agentes do projeto
// continuam conferidos antes; os hooks de comando destrutivo e de arquivo de segredo continuam valendo no runtime.
const FULL_ACCESS_TOOLS = [Tool.READ, Tool.GLOB, Tool.GREP, Tool.EDIT, Tool.WRITE, Tool.BASH, Tool.WEB_SEARCH, Tool.WEB_FETCH] as const
const FULL_ACCESS_ROLES: readonly Role[] = [Role.DEVELOPER, Role.DOCUMENTATION]

const VALIDATION_WRITE_TOOLS = VALIDATION_WRITE_DIRS.flatMap((dir): AgentToolRuleType[] => [`${Tool.WRITE}(./${dir}/**)`, `${Tool.EDIT}(./${dir}/**)`])

const READ_RULE = /^(?:Read|Glob|Grep)\(/

// Argos consultor: mesma tarefa aprovada, só leitura. Em projeto profissional não sai da pasta da tarefa.
function buildTaskAdvisor<T>(definition: AgentDefinitionType<T>, scope: CorrelationContextType, taskId?: string): AgentDefinitionType<T> {
  if (!scope.policy?.approved || !scope.trelloCardId || !taskId || taskId !== scope.taskId)
    throw new Error('Consulta exige tarefa aprovada com cartão confirmado')
  const restricted = scope.policy.professional || scope.policy.confidential
  const allowedTools = restricted ? WORKSPACE_READ_TOOLS : definition.allowedTools.filter((tool) => READ_RULE.test(tool))
  return { ...definition, allowedTools, customTools: [], mcpServers: [], skills: [], unrestricted: false }
}

// Hermes a pedido de qualquer agente (decisão do dono, 30/12/2026): dentro ou fora de tarefa, só os comandos do pedido.
// A lista exata (exact-command.hook.ts) e o hook de arquivo de segredo continuam no runtime.
function buildCommandOperator<T>(definition: AgentDefinitionType<T>): AgentDefinitionType<T> {
  return { ...definition, allowedTools: [...WORKSPACE_READ_TOOLS, Tool.BASH], customTools: [], mcpServers: [], skills: [], unrestricted: false }
}

// Leitor econômico: só lê, na pasta de quem pediu, sem ferramenta, MCP nem skill.
function buildBulkReader<T>(definition: AgentDefinitionType<T>): AgentDefinitionType<T> {
  return { ...definition, allowedTools: [...WORKSPACE_READ_TOOLS], customTools: [], mcpServers: [], skills: [], unrestricted: false }
}

export function applyPolicy<T>(definition: AgentDefinitionType<T>, scope: CorrelationContextType, taskId?: string, fullAccess = false): AgentDefinitionType<T> {
  const { role, allowedTools } = definition
  if (role === Role.ARGOS) {
    if (scope.projectId && definition.taskAdvisor) return buildTaskAdvisor(definition, scope, taskId)
    if (scope.projectId) throw new Error('Argos não roda dentro de tarefa de projeto')
    return { ...definition, allowedTools: [], customTools: [], mcpServers: [], skills: [], unrestricted: false }
  }
  if (role === Role.BULK_READER) return buildBulkReader(definition)
  if (role === Role.MACHINE_OPERATOR && definition.commandAllowlist?.length) return buildCommandOperator(definition)
  if (role === Role.MACHINE_OPERATOR && scope.projectId) throw new Error('Operador da máquina só roda em tarefa de projeto com comandos validados')
  if (definition.unrestricted && UNRESTRICTED_ROLES.has(role)) return { ...definition, allowedTools: [...FULL_ACCESS_TOOLS] }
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
    // A peça visual só gera: sem Hermes, o modelo não troca a geração por uma montagem feita no terminal.
    // O Finalizer dela também não: o sistema já diz a ele o que vai ser enviado, e conferir arquivo só gera aviso de falha.
    customTools: definition.generatesImages || (role === Role.FINALIZER && policy.operation === Operation.VisualAsset) ? [] : (scope.projectTools?.[role] ?? []),
    skills: [],
  }
  if (![Role.DEVELOPER, Role.SUPERVISOR, Role.REVIEWER, Role.DOCUMENTATION, Role.FINALIZER].includes(role))
    throw Error('Etapa incompatível com tarefa de projeto')
  if (fullAccess && FULL_ACCESS_ROLES.includes(role)) return { ...scoped, allowedTools: [...FULL_ACCESS_TOOLS], skills: definition.skills }
  if (role === Role.FINALIZER || rules.access === 'none') return { ...scoped, allowedTools: [], mcpServers: [] }
  if (rules.access === 'public') return { ...scoped, allowedTools: role === Role.DEVELOPER ? [Tool.WEB_SEARCH, Tool.WEB_FETCH] : [], mcpServers: [] }
  if (rules.access === 'read' || role === Role.SUPERVISOR || role === Role.REVIEWER)
    return { ...scoped, allowedTools: WORKSPACE_READ_TOOLS, mcpServers: policy.operation === Operation.Audit ? [] : scoped.mcpServers }
  if (rules.access === 'test' && role === Role.DEVELOPER)
    return { ...scoped, allowedTools: [...WORKSPACE_READ_TOOLS, ...VALIDATION_WRITE_TOOLS, Tool.BASH], skills: definition.skills }
  if (rules.access === 'docs' || role === Role.DOCUMENTATION)
    return { ...scoped, allowedTools: [...WORKSPACE_READ_TOOLS, 'Edit(./**/*.md)', 'Write(./**/*.md)'] }
  if (role !== Role.DEVELOPER) throw Error('Papel sem permissão operacional')
  return {
    ...scoped,
    allowedTools: [...WORKSPACE_READ_TOOLS, 'Edit(./**)', 'Write(./**)', ...definition.allowedTools.filter((t) => t.startsWith('Bash(npm '))],
    skills: definition.skills,
  }
}

import { AgentAccountEnum as Account } from '../../domain/agent-account.enum.js'
import { AgentRoleEnum as Role } from '../../domain/agent-role.enum.js'
import { policies, technicalRoles, type ExecutionPolicy } from '../../domain/operation-policy.js'

export type ModelSettings = {
  AGENT_WORK_PROJECTS: string
  AGENT_ECONOMY_MODEL: string
  ANTHROPIC_MODEL: string
  AGENT_STANDARD_MODEL?: string
  AGENT_SUPPORT_MODEL?: string
}

export function routeAccount(role: Role, scope: ExecutionPolicy | undefined, settings: ModelSettings, economy = false, override?: string) {
  const technical = scope && policies[scope.operation].technical && technicalRoles.has(role)
  const permitted = settings.AGENT_WORK_PROJECTS.split(',').map((slug) => slug.trim().toLowerCase())
  if (scope && !scope.approved) throw new Error('Operação sem aprovação válida')
  if (scope?.professional && technical && !permitted.includes(scope.slug)) throw new Error('Projeto fora da lista profissional autorizada')
  if (scope?.confidential && !technical) throw new Error('Dados confidenciais exigem etapa técnica autorizada')
  const account = scope?.professional && technical ? Account.WORK : Account.PERSONAL
  const complexity = role === Role.FINALIZER ? 'low' : technical && role === Role.REVIEWER ? 'high' : (scope?.complexity ?? (economy ? 'low' : undefined))
  const model =
    override ??
    routeSupportModel(role, scope, settings) ??
    (complexity === 'low'
      ? settings.AGENT_ECONOMY_MODEL
      : complexity === 'medium'
        ? settings.AGENT_STANDARD_MODEL || settings.ANTHROPIC_MODEL
        : settings.ANTHROPIC_MODEL)
  return { account, model }
}

export type ContextProjectType = { slug: string; professional: boolean }

// Etapas que leem conteúdo de um projeto antes de existir demanda aprovada: o Atlas planejando e o James conversando sobre ele.
// Projeto profissional roda na conta de trabalho, para o conteúdo confidencial nunca ir à conta pessoal. Lista fechada de papéis e
// só projeto em AGENT_WORK_PROJECTS; nenhuma dessas etapas executa nada no projeto, por isso não exigem a aprovação da demanda.
const CONTEXT_PROJECT_ROLES: ReadonlySet<Role> = new Set([Role.PROJECT_MANAGER, Role.CONVERSATIONAL])

export function routeContextProjectAccount(role: Role, contextProject: ContextProjectType, settings: ModelSettings, economy = false, override?: string) {
  if (!CONTEXT_PROJECT_ROLES.has(role)) throw new Error('Contexto de projeto exclusivo do Atlas e do James')
  const route = routeAccount(role, undefined, settings, economy, override)
  if (!contextProject.professional) return route
  const permitted = settings.AGENT_WORK_PROJECTS.split(',').map((slug) => slug.trim().toLowerCase())
  if (!permitted.includes(contextProject.slug)) throw new Error('Projeto fora da lista profissional autorizada')
  return { ...route, account: Account.WORK }
}

// Plano e revisão custavam quase tanto quanto o próprio desenvolvimento. Só a complexidade alta mantém o modelo principal.
// Revisão sem projeto (complexidade desconhecida) também continua no principal.
function routeSupportModel(role: Role, scope: ExecutionPolicy | undefined, settings: ModelSettings): string | undefined {
  if (!settings.AGENT_SUPPORT_MODEL || scope?.complexity === 'high') return undefined
  if (role === Role.SUPERVISOR) return settings.AGENT_SUPPORT_MODEL
  if (role === Role.REVIEWER && scope) return settings.AGENT_SUPPORT_MODEL
  return undefined
}

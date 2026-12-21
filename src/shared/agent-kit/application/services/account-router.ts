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

export type PlanningProjectType = { slug: string; professional: boolean }

// O Atlas planeja projeto profissional na conta de trabalho: o pedido confidencial nunca vai para a conta pessoal.
// Só o Atlas e só projeto da lista profissional; planejar não executa nada, por isso não exige a aprovação da demanda.
export function routePlanningAccount(role: Role, planning: PlanningProjectType, settings: ModelSettings, economy = false, override?: string) {
  if (role !== Role.PROJECT_MANAGER) throw new Error('Planejamento de projeto é exclusivo do Atlas')
  const route = routeAccount(role, undefined, settings, economy, override)
  if (!planning.professional) return route
  const permitted = settings.AGENT_WORK_PROJECTS.split(',').map((slug) => slug.trim().toLowerCase())
  if (!permitted.includes(planning.slug)) throw new Error('Projeto fora da lista profissional autorizada')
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

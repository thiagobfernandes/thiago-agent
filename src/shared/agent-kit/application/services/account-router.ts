import { AgentAccountEnum as Account } from '../../domain/agent-account.enum.js'
import { AgentRoleEnum as Role } from '../../domain/agent-role.enum.js'
import { policies, technicalRoles, type ExecutionPolicy } from '../../domain/operation-policy.js'
import { chooseModel, type ModelPolicySettingsType } from './model-policy.js'

export type ModelSettings = ModelPolicySettingsType & { AGENT_WORK_PROJECTS: string }

export function routeAccount(role: Role, scope: ExecutionPolicy | undefined, settings: ModelSettings, economy = false, override?: string) {
  const technical = scope && policies[scope.operation].technical && technicalRoles.has(role)
  const permitted = settings.AGENT_WORK_PROJECTS.split(',').map((slug) => slug.trim().toLowerCase())
  if (scope && !scope.approved) throw new Error('Operação sem aprovação válida')
  if (scope?.professional && technical && !permitted.includes(scope.slug)) throw new Error('Projeto fora da lista profissional autorizada')
  if (scope?.confidential && !technical) throw new Error('Dados confidenciais exigem etapa técnica autorizada')
  const account = scope?.professional && technical ? Account.WORK : Account.PERSONAL
  return { account, ...chooseModel({ role, scope, settings, economy, override }) }
}

export type ContextProjectType = { slug: string; professional: boolean }

// Etapas que leem conteúdo de um projeto antes de existir demanda aprovada: o Atlas planejando e o James conversando sobre ele.
// Projeto profissional roda na conta de trabalho, para o conteúdo confidencial nunca ir à conta pessoal. Lista fechada de papéis e
// só projeto em AGENT_WORK_PROJECTS; não exigem a aprovação da demanda: Atlas e James só leem, e o operador da máquina age a pedido direto do dono.
const CONTEXT_PROJECT_ROLES: ReadonlySet<Role> = new Set([Role.PROJECT_MANAGER, Role.CONVERSATIONAL, Role.MACHINE_OPERATOR, Role.BULK_READER])

export function routeContextProjectAccount(role: Role, contextProject: ContextProjectType, settings: ModelSettings, economy = false, override?: string) {
  if (!CONTEXT_PROJECT_ROLES.has(role)) throw new Error('Contexto de projeto exclusivo do Atlas, do James, do operador da máquina e do leitor')
  const route = routeAccount(role, undefined, settings, economy, override)
  if (!contextProject.professional) return route
  const permitted = settings.AGENT_WORK_PROJECTS.split(',').map((slug) => slug.trim().toLowerCase())
  if (!permitted.includes(contextProject.slug)) throw new Error('Projeto fora da lista profissional autorizada')
  return { ...route, account: Account.WORK }
}

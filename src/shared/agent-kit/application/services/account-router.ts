import { AgentAccountEnum as Account } from '../../domain/agent-account.enum.js'
import { AgentRoleEnum as Role } from '../../domain/agent-role.enum.js'
import { policies, technicalRoles, type ExecutionPolicy } from '../../domain/operation-policy.js'

export type ModelSettings = {
  AGENT_WORK_PROJECTS: string
  AGENT_ECONOMY_MODEL: string
  ANTHROPIC_MODEL: string
  AGENT_STANDARD_MODEL?: string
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
    (complexity === 'low'
      ? settings.AGENT_ECONOMY_MODEL
      : complexity === 'medium'
        ? settings.AGENT_STANDARD_MODEL || settings.ANTHROPIC_MODEL
        : settings.ANTHROPIC_MODEL)
  return { account, model }
}

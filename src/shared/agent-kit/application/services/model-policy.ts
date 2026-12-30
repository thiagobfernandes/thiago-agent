import { AgentRoleEnum as Role } from '../../domain/agent-role.enum.js'
import { ModelDecisionReasonEnum as Reason, ModelPolicyEnum, type ModelDecisionType } from '../../domain/model-decision.type.js'
import type { ExecutionPolicy } from '../../domain/operation-policy.js'

export type ModelPolicySettingsType = {
  ANTHROPIC_MODEL: string
  AGENT_ECONOMY_MODEL: string
  AGENT_STANDARD_MODEL?: string
  AGENT_SUPPORT_MODEL?: string
  AGENT_MODEL_POLICY?: ModelPolicyEnum
  AGENT_DEVELOPER_MODEL_BY_COMPLEXITY?: boolean
}

export type ModelChoiceType = { model: string; decision: ModelDecisionType }

type ModelRequestType = { role: Role; scope?: ExecutionPolicy; settings: ModelPolicySettingsType; economy: boolean; override?: string }

const PLANNING_AND_REVIEW: ReadonlySet<Role> = new Set([Role.SUPERVISOR, Role.REVIEWER])
const IMPLEMENTATION: ReadonlySet<Role> = new Set([Role.DEVELOPER, Role.DOCUMENTATION])

// Escolhe só o modelo. Conta, aprovação, ferramentas e permissões são decididas antes (routeAccount, applyPolicy, hooks)
// e não dependem desta escolha: nenhum modelo afrouxa controle de autorização.
export function chooseModel(request: ModelRequestType): ModelChoiceType {
  const policy = request.settings.AGENT_MODEL_POLICY ?? ModelPolicyEnum.COMPLEXITY
  const complexity = request.scope?.complexity
  const complexitySource = request.scope?.complexitySource
  const decide = (model: string, reason: Reason): ModelChoiceType => ({
    model,
    decision: complexitySource ? { policy, complexity, complexitySource, reason } : { policy, complexity, reason },
  })
  if (request.override) return decide(request.override, Reason.DEFINITION_MODEL)
  // O leitor existe para tirar a leitura em lote do modelo principal: fica no econômico mesmo em tarefa complexa (ADR-T09).
  if (request.role === Role.BULK_READER) return decide(request.settings.AGENT_ECONOMY_MODEL, Reason.ECONOMY_DEFINITION)
  if (request.economy && complexity !== 'high') return decide(request.settings.AGENT_ECONOMY_MODEL, Reason.ECONOMY_DEFINITION)
  if (policy === ModelPolicyEnum.PRINCIPAL) return decide(request.settings.ANTHROPIC_MODEL, Reason.POLICY_DISABLED)
  if (request.role === Role.FINALIZER) return decide(request.settings.AGENT_ECONOMY_MODEL, Reason.ECONOMY_DEFINITION)
  if (PLANNING_AND_REVIEW.has(request.role)) return choosePlanningOrReviewModel(request, decide)
  if (IMPLEMENTATION.has(request.role)) return chooseImplementationModel(request, decide)
  return decide(request.settings.ANTHROPIC_MODEL, Reason.PRINCIPAL_ROLE)
}

type DecideType = (model: string, reason: Reason) => ModelChoiceType

// Plano e revisão custavam quase tanto quanto o desenvolvimento: em tarefa simples ou média usam o perfil intermediário.
// Complexidade alta e efeito externo em projeto profissional (deploy, envio, exclusão) mantêm o principal. Revisão sem
// projeto (complexidade desconhecida) também fica no principal.
// Sem AGENT_SUPPORT_MODEL, o plano cai no AGENT_STANDARD_MODEL (como antes) e a revisão fica no principal.
function choosePlanningOrReviewModel({ role, scope, settings }: ModelRequestType, decide: DecideType): ModelChoiceType {
  const supportModel = role === Role.SUPERVISOR ? settings.AGENT_SUPPORT_MODEL || settings.AGENT_STANDARD_MODEL : settings.AGENT_SUPPORT_MODEL
  if (!supportModel) return decide(settings.ANTHROPIC_MODEL, Reason.PRINCIPAL_ROLE)
  if (scope?.complexity === 'high') return decide(settings.ANTHROPIC_MODEL, Reason.PRINCIPAL_BY_COMPLEXITY)
  if (scope && isRiskElevated(scope)) return decide(settings.ANTHROPIC_MODEL, Reason.RISK_ELEVATED)
  if (role === Role.REVIEWER && !scope) return decide(settings.ANTHROPIC_MODEL, Reason.UNSCOPED)
  return decide(supportModel, Reason.SUPPORT_BY_COMPLEXITY)
}

// Developer e Documentation ficam no principal. Trocar o modelo deles é um experimento separado (desligado por padrão)
// e nunca desce ao modelo econômico: no máximo o perfil intermediário, em tarefa simples ou média sem risco elevado.
function chooseImplementationModel({ scope, settings }: ModelRequestType, decide: DecideType): ModelChoiceType {
  const experiment = settings.AGENT_DEVELOPER_MODEL_BY_COMPLEXITY && settings.AGENT_STANDARD_MODEL && scope
  if (!experiment || scope.complexity === 'high' || isRiskElevated(scope)) return decide(settings.ANTHROPIC_MODEL, Reason.PRINCIPAL_ROLE)
  return decide(settings.AGENT_STANDARD_MODEL!, Reason.DEVELOPER_EXPERIMENT)
}

// Risco é separado de esforço: um envio curto pode ser simples e ainda ter efeito externo. Na conta de trabalho, efeito
// externo pedido explicitamente (deploy, publicar, excluir, enviar a terceiros) eleva a cautela.
function isRiskElevated(scope: ExecutionPolicy): boolean {
  return scope.professional && scope.externalEffect === true
}

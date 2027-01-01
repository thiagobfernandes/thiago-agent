import { HandoffOutcomeEnum } from '../../../agents/index.js'
import type { DeveloperReportType, ExecutionPlanType, HandoffAnswerType, ReviewVerdictType } from '../../../agents/index.js'
import { HandoffEffectEnum } from '../../domain/enums/handoff-effect.enum.js'
import { HandoffRejectionEnum } from '../../domain/enums/handoff-rejection.enum.js'
import { HandoffStatusEnum } from '../../domain/enums/handoff-status.enum.js'
import { MAX_REVIEW_ROUNDS } from '../routing/track-routing.js'
import { buildAccessQuestion, extractAccessRequest } from './task-access.js'
import type { TaskExecutionStateType } from './task-execution.state.js'
import { buildBlockedQuestion, buildDecisionRequest, buildQuestionsMessage, buildRepeatedQuestion } from './task-messages.js'
import {
  HandoffAgentEnum,
  answerHandoff,
  buildDeveloperStage,
  buildReviewerStage,
  countStageHops,
  extractDeveloperHandoffRequest,
  findHandoffById,
  findPendingHandoff,
  findScopeExpansion,
  MAX_HANDOFF_HOPS_PER_STAGE,
  openHandoff,
  rejectHandoff,
  type TechnicalHandoffType,
} from './technical-handoff.js'

// Resposta que amplia os caminhos aprovados volta ao controle de escopo: nada roda até um plano revisado ser aprovado.
export function buildScopedAnswer(handoffAnswer: HandoffAnswerType, previousPlan: ExecutionPlanType | undefined, nextPlan: ExecutionPlanType): HandoffAnswerType {
  const newPaths = findScopeExpansion(previousPlan, nextPlan)
  if (!newPaths.length || handoffAnswer.outcome === HandoffOutcomeEnum.NEEDS_INTERVENTION) return handoffAnswer
  return {
    ...handoffAnswer,
    outcome: HandoffOutcomeEnum.NEEDS_INTERVENTION,
    answer: `A resposta técnica sai do escopo aprovado (${newPaths.join(', ')}). Preciso de um plano revisado e da sua aprovação antes de continuar.`,
    alternatives: [
      { option: 'Revisar o plano com os novos caminhos', effect: 'o Atlas monta a revisão e nada roda até você aprovar' },
      { option: 'Manter o escopo atual', effect: 'retomo a tarefa só nos caminhos já aprovados, sem a mudança sugerida' },
    ],
  }
}

export function buildSupervisorRequest(state: TaskExecutionStateType): string {
  const pendingHandoff = findPendingHandoff(state)
  if (pendingHandoff?.to !== HandoffAgentEnum.SUPERVISOR) return state.request
  return [
    state.request,
    `Transferência ${pendingHandoff.id} do Developer (sem autorização adicional). Responda em handoffAnswer e nos passos do plano. Preserve o escopo aprovado.`,
    `Motivo: ${pendingHandoff.reason}`,
    `Pergunta: ${pendingHandoff.question}`,
    ...pendingHandoff.evidence.map((evidence) => `Evidência: ${evidence}`),
  ].join('\n')
}

// Resposta sem handoffAnswer (Supervisor antigo, diário anterior à RM-024) conta como decisão: o plano ajustado é a resposta.
export function buildSupervisorAnswerUpdate(
  pendingHandoff: TechnicalHandoffType,
  plan: ExecutionPlanType,
  result: { executionId: string; costUsd: number },
  state: TaskExecutionStateType,
): Partial<TaskExecutionStateType> {
  const planVersion = state.planVersion + 1
  const handoffAnswer = buildScopedAnswer(
    plan.handoffAnswer ?? { outcome: HandoffOutcomeEnum.DECISION, answer: plan.summary, evidence: [] },
    state.executionPlan,
    plan,
  )
  const answeredHandoff = answerHandoff(pendingHandoff, handoffAnswer, { executionId: result.executionId, planVersion, costUsd: result.costUsd })
  const intervention =
    answeredHandoff.effect === HandoffEffectEnum.BLOCKED_FOR_OWNER ? buildBlockedQuestion(buildDecisionRequest(handoffAnswer), plan) : undefined
  return {
    needsProjectPlan: false,
    executionPlan: intervention?.executionPlan ?? plan,
    planVersion,
    questionRounds: state.questionRounds + 1,
    pendingHandoffId: undefined,
    technicalHandoffs: [answeredHandoff],
    totalCostUsd: result.costUsd,
    ...(intervention ? { finalMessage: intervention.finalMessage } : buildQuestionsMessage(plan.blockingQuestions, true)),
  }
}

export function buildDeveloperUpdate(
  developerReport: DeveloperReportType,
  executionId: string,
  costUsd: number,
  state: TaskExecutionStateType,
): Partial<TaskExecutionStateType> {
  const answeredClarification = buildClarificationAnswer(developerReport, executionId, state)
  const handoffRequest = extractDeveloperHandoffRequest(developerReport)
  const base = { totalCostUsd: costUsd, pendingHandoffId: undefined, technicalHandoffs: answeredClarification ? [answeredClarification] : [] }
  const ownerQuestion = developerReport.ownerDecision ?? buildPendingAccessQuestion(developerReport)
  if (ownerQuestion && state.executionPlan)
    return {
      ...base,
      developerReport: { ...developerReport, technicalQuestion: undefined },
      ...buildBlockedQuestion(ownerQuestion, state.executionPlan),
    }
  if (!handoffRequest) return { ...base, developerReport: { ...developerReport, technicalQuestion: undefined } }
  const stage = buildDeveloperStage(state)
  const remainingHops = MAX_HANDOFF_HOPS_PER_STAGE - countStageHops(state, HandoffAgentEnum.DEVELOPER, stage)
  const openedHandoff = openHandoff({ request: handoffRequest, from: HandoffAgentEnum.DEVELOPER, stage, executionId, remainingHops }, state)
  const repeatedHandoff = findHandoffById(state, openedHandoff.id)
  if (repeatedHandoff && state.executionPlan)
    return { ...base, developerReport: { ...developerReport, technicalQuestion: undefined }, ...buildRepeatedQuestion(repeatedHandoff, state.executionPlan) }
  const handoff =
    openedHandoff.status === HandoffStatusEnum.PENDING && remainingHops <= 0 ? rejectHandoff(openedHandoff, HandoffRejectionEnum.HOP_LIMIT) : openedHandoff
  const technicalHandoffs = [...base.technicalHandoffs, handoff]
  if (handoff.status !== HandoffStatusEnum.PENDING && state.executionPlan) {
    return {
      ...base,
      technicalHandoffs,
      developerReport: { ...developerReport, technicalQuestion: handoff.question },
      ...buildBlockedQuestion(handoff.question, state.executionPlan),
    }
  }
  // A pergunta aceita fica também no campo legado: avisos de andamento e registro da demanda continuam lendo technicalQuestion.
  return { ...base, technicalHandoffs, pendingHandoffId: handoff.id, developerReport: { ...developerReport, technicalQuestion: handoff.question } }
}

// Pedido de acesso sem pergunta ao dono também para a etapa: o withAccess resolve antes; se não resolver, a pergunta é esta.
export function buildPendingAccessQuestion(developerReport: DeveloperReportType): string | undefined {
  const accessRequest = extractAccessRequest(developerReport)
  return accessRequest ? buildAccessQuestion(accessRequest) : undefined
}

// O Developer respondeu à pergunta do Reviewer; sem handoffAnswer, a resposta é registrada como evidência insuficiente.
export function buildClarificationAnswer(developerReport: DeveloperReportType, executionId: string, state: TaskExecutionStateType): TechnicalHandoffType | undefined {
  const pendingHandoff = findPendingHandoff(state)
  if (pendingHandoff?.to !== HandoffAgentEnum.DEVELOPER) return undefined
  const handoffAnswer = developerReport.handoffAnswer ?? {
    outcome: HandoffOutcomeEnum.INSUFFICIENT_EVIDENCE,
    answer: 'O Developer não respondeu à pergunta.',
    evidence: [],
  }
  return answerHandoff(pendingHandoff, handoffAnswer, { executionId, planVersion: state.planVersion })
}

// O esclarecimento acompanha a reprovação: aprovado, não há o que perguntar. Rota proibida é descartada e o veredito segue.
export function buildReviewerClarification(reviewVerdict: ReviewVerdictType, executionId: string, state: TaskExecutionStateType): Partial<TaskExecutionStateType> {
  if (!reviewVerdict.clarification || reviewVerdict.approved) return {}
  const remainingHops = (state.reviewRoundLimit ?? MAX_REVIEW_ROUNDS) - state.reviewRounds - 1
  const handoff = openHandoff(
    { request: reviewVerdict.clarification, from: HandoffAgentEnum.REVIEWER, stage: buildReviewerStage(state.reviewRounds + 1), executionId, remainingHops },
    state,
  )
  return { technicalHandoffs: [handoff], pendingHandoffId: handoff.status === HandoffStatusEnum.PENDING ? handoff.id : undefined }
}

export function buildAnswerForRequester(handoff: TechnicalHandoffType | undefined) {
  if (!handoff?.answer) return undefined
  return { question: handoff.question, outcome: handoff.answer.outcome, answer: handoff.answer.answer, evidence: handoff.answer.evidence }
}

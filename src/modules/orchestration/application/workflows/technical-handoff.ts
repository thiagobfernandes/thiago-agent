import { createHash } from 'node:crypto'
import { HandoffOutcomeEnum } from '../../../agents/index.js'
import type { DeveloperReportType, HandoffAnswerType, HandoffRequestType } from '../../../agents/index.js'
import { HandoffEffectEnum } from '../../domain/enums/handoff-effect.enum.js'
import { HandoffRejectionEnum } from '../../domain/enums/handoff-rejection.enum.js'
import { HandoffStatusEnum } from '../../domain/enums/handoff-status.enum.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

export enum HandoffAgentEnum {
  DEVELOPER = 'developer',
  REVIEWER = 'reviewer',
  SUPERVISOR = 'supervisor',
}

// Lista fechada (RM-024): outra rota só entra com cenário e teste. A transferência não muda dono, conta, projeto nem permissões:
// cada nó continua rodando com a própria definição e o mesmo contexto.
const HANDOFF_ROUTES: Readonly<Record<string, readonly string[]>> = {
  [HandoffAgentEnum.DEVELOPER]: [HandoffAgentEnum.SUPERVISOR],
  [HandoffAgentEnum.REVIEWER]: [HandoffAgentEnum.DEVELOPER],
}

// Encaminhamentos por etapa (RM-025, valor da auditoria). A resposta vinculada volta ao solicitante sem contar outro salto.
export const MAX_HANDOFF_HOPS_PER_STAGE = 2

export type HandoffAnswerRecordType = HandoffAnswerType & { executionId?: string; planVersion: number; costUsd?: number }

export type TechnicalHandoffType = {
  id: string
  taskId: string
  planVersion: number
  executionId?: string
  stage: string
  from: HandoffAgentEnum
  to: string
  reason: string
  question: string
  evidence: string[]
  remainingHops: number
  status: HandoffStatusEnum
  rejection?: HandoffRejectionEnum
  answer?: HandoffAnswerRecordType
  effect: HandoffEffectEnum
}

export type OpenHandoffPropsType = {
  request: HandoffRequestType
  from: HandoffAgentEnum
  stage: string
  executionId?: string
  remainingHops: number
}

// Mesma pergunta, mesmo remetente e mesma etapa = mesmo id: reconhece repetição e ciclo sem depender do texto do modelo.
export function buildHandoffId(taskId: string, stage: string, from: string, to: string, question: string): string {
  const normalizedQuestion = question.trim().toLowerCase().replace(/\s+/g, ' ')
  return createHash('sha256').update([taskId, stage, from, to, normalizedQuestion].join('\u0000')).digest('hex').slice(0, 16)
}

export function openHandoff(openHandoffProps: OpenHandoffPropsType, state: TaskExecutionStateType): TechnicalHandoffType {
  const { request, from, stage, executionId, remainingHops } = openHandoffProps
  const handoff: TechnicalHandoffType = {
    id: buildHandoffId(state.taskId, stage, from, request.to, request.question),
    taskId: state.taskId,
    planVersion: state.planVersion,
    executionId,
    stage,
    from,
    to: request.to,
    reason: request.reason,
    question: request.question,
    evidence: request.evidence,
    remainingHops,
    status: HandoffStatusEnum.PENDING,
    effect: from === HandoffAgentEnum.DEVELOPER ? HandoffEffectEnum.SUPERVISOR_ANSWERS : HandoffEffectEnum.DEVELOPER_ANSWERS,
  }
  const rejection = findHandoffRejection(handoff, state)
  return rejection ? rejectHandoff(handoff, rejection) : handoff
}

export function rejectHandoff(handoff: TechnicalHandoffType, rejection: HandoffRejectionEnum): TechnicalHandoffType {
  const effect = handoff.from === HandoffAgentEnum.REVIEWER ? HandoffEffectEnum.DISCARDED : HandoffEffectEnum.BLOCKED_FOR_OWNER
  return { ...handoff, status: HandoffStatusEnum.REJECTED, rejection, effect }
}

export function findHandoffRejection(handoff: TechnicalHandoffType, state: TaskExecutionStateType): HandoffRejectionEnum | undefined {
  if (!HANDOFF_ROUTES[handoff.from]?.includes(handoff.to)) return HandoffRejectionEnum.FORBIDDEN_ROUTE
  if (handoff.planVersion !== state.planVersion) return HandoffRejectionEnum.STALE_PLAN
  const scopePaths = buildScopePaths(state)
  if (!handoff.evidence.every((evidence) => isEvidenceInScope(evidence, scopePaths))) return HandoffRejectionEnum.EVIDENCE_OUT_OF_SCOPE
  return undefined
}

export function answerHandoff(
  handoff: TechnicalHandoffType,
  handoffAnswer: HandoffAnswerType,
  answerContext: { executionId?: string; planVersion: number; costUsd?: number },
): TechnicalHandoffType {
  return {
    ...handoff,
    status: HandoffStatusEnum.ANSWERED,
    answer: { ...handoffAnswer, ...answerContext },
    effect: decideAnswerEffect(handoff, handoffAnswer),
  }
}

// Campo legado: technicalQuestion vira transferência ao Supervisor. Com os dois formatos, vale só o handoff (uma consulta).
export function extractDeveloperHandoffRequest(developerReport: Partial<DeveloperReportType>): HandoffRequestType | undefined {
  if (developerReport.handoff) return developerReport.handoff
  if (!developerReport.technicalQuestion) return undefined
  return { to: HandoffAgentEnum.SUPERVISOR, reason: 'dúvida técnica', question: developerReport.technicalQuestion, evidence: [] }
}

export function findPendingHandoff(state: TaskExecutionStateType): TechnicalHandoffType | undefined {
  if (!state.pendingHandoffId) return undefined
  return state.technicalHandoffs.find((handoff) => handoff.id === state.pendingHandoffId && handoff.status === HandoffStatusEnum.PENDING)
}

// A resposta que gerou o plano atual é a que o Developer precisa ver; respostas anteriores já foram consumidas.
export function findCurrentSupervisorAnswer(state: TaskExecutionStateType): TechnicalHandoffType | undefined {
  return state.technicalHandoffs.find(
    (handoff) =>
      handoff.from === HandoffAgentEnum.DEVELOPER && handoff.status === HandoffStatusEnum.ANSWERED && handoff.answer?.planVersion === state.planVersion,
  )
}

export function findClarificationAnswer(state: TaskExecutionStateType): TechnicalHandoffType | undefined {
  return state.technicalHandoffs.find(
    (handoff) =>
      handoff.from === HandoffAgentEnum.REVIEWER && handoff.status === HandoffStatusEnum.ANSWERED && handoff.stage === buildReviewerStage(state.reviewRounds),
  )
}

// Etapa = rodada do Developer. Sem o número da dúvida: a mesma pergunta na mesma etapa tem o mesmo id (repetição ou ciclo).
export function buildDeveloperStage(state: TaskExecutionStateType): string {
  return `developer:${state.reviewRounds}`
}

// Saltos já usados pelo remetente nesta etapa, contados na trilha gravada no diário: o limite sobrevive a reinício.
export function countStageHops(state: TaskExecutionStateType, from: HandoffAgentEnum, stage: string): number {
  return state.technicalHandoffs.filter((handoff) => handoff.from === from && handoff.stage === stage && handoff.status !== HandoffStatusEnum.REJECTED).length
}

export function findHandoffById(state: TaskExecutionStateType, handoffId: string): TechnicalHandoffType | undefined {
  return state.technicalHandoffs.find((handoff) => handoff.id === handoffId)
}

// Caminho novo na resposta = escopo maior que o aprovado (migração, outro repositório, ação fora do plano).
export function findScopeExpansion(previousPlan: { affectedPaths: string[] } | undefined, nextPlan: { affectedPaths: string[] }): string[] {
  const approvedPaths = (previousPlan?.affectedPaths ?? []).map(normalizeRelativePath)
  return nextPlan.affectedPaths
    .map(normalizeRelativePath)
    .filter((nextPath) => !approvedPaths.some((approvedPath) => nextPath === approvedPath || nextPath.startsWith(approvedPath.replace(/\/?$/, '/'))))
}

export function buildReviewerStage(reviewRound: number): string {
  return `reviewer:${reviewRound}`
}

// Reducer do estado: o mesmo id grava uma vez e as atualizações (resposta, recusa) substituem o registro.
export function mergeHandoffs(current: TechnicalHandoffType[], next: TechnicalHandoffType[]): TechnicalHandoffType[] {
  const merged = new Map(current.map((handoff) => [handoff.id, handoff]))
  for (const handoff of next) merged.set(handoff.id, handoff)
  return [...merged.values()]
}

function decideAnswerEffect(handoff: TechnicalHandoffType, handoffAnswer: HandoffAnswerType): HandoffEffectEnum {
  if (handoff.from === HandoffAgentEnum.REVIEWER) return HandoffEffectEnum.REVIEWER_RECHECKS
  if (handoffAnswer.outcome === HandoffOutcomeEnum.NEEDS_INTERVENTION) return HandoffEffectEnum.BLOCKED_FOR_OWNER
  return HandoffEffectEnum.DEVELOPER_CONTINUES
}

function buildScopePaths(state: TaskExecutionStateType): string[] {
  return [
    ...(state.executionPlan?.affectedPaths ?? []),
    ...(state.executionPlan?.readings?.map((reading) => reading.path) ?? []),
    ...(state.developerReport?.changedFiles ?? []),
  ].map(normalizeRelativePath)
}

// Referência válida: caminho relativo do workspace (com :linhas opcional), sem subir de pasta, igual a um caminho do escopo
// ou dentro de uma pasta dele.
function isEvidenceInScope(evidence: string, scopePaths: string[]): boolean {
  const evidencePath = normalizeRelativePath(evidence.replace(/:\d+(?:-\d+)?$/, ''))
  if (!evidencePath || evidencePath.startsWith('/') || evidencePath.startsWith('~') || evidencePath.split('/').includes('..')) return false
  return scopePaths.some((scopePath) => evidencePath === scopePath || evidencePath.startsWith(scopePath.replace(/\/?$/, '/')))
}

function normalizeRelativePath(candidatePath: string): string {
  return candidatePath.trim().replace(/^\.\//, '')
}

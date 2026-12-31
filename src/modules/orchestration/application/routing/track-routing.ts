import { END } from '@langchain/langgraph'
import { TaskExecutionNodeEnum } from '../../domain/enums/task-execution-node.enum.js'
import type { TaskExecutionStateType } from '../workflows/task-execution.state.js'
import { HandoffAgentEnum, findPendingHandoff } from '../workflows/technical-handoff.js'
import { findTrackRoute } from './track-route.registry.js'
import { AfterApprovalEnum, AfterWorkEnum, type ExecutorNodeType } from './track-route.type.js'

export const UNTRACKED_DEVELOPMENT = 'O desenvolvimento precisa de um plano aprovado e de um cartão confirmado no Trello.'
export const MAX_REVIEW_ROUNDS = 3

// As rotas não conhecem trilhas: leem a declaração da trilha do plano (routes/).

export function routeAfterPlanning(state: TaskExecutionStateType): ExecutorNodeType | typeof END {
  const route = findTrackRoute(state.executionPlan?.track)
  if (hasBlockingQuestions(state) || (route.requiresCard && !state.trelloCardId)) return END
  return route.executor
}

export function routeAfterDevelopment(state: TaskExecutionStateType): TaskExecutionNodeEnum | typeof END {
  if (hasBlockingQuestions(state)) return END
  if (findPendingHandoff(state)?.to === HandoffAgentEnum.SUPERVISOR) return TaskExecutionNodeEnum.SUPERVISOR
  if (!state.trelloCardId && state.developerReport?.changedFiles.length) throw new Error(UNTRACKED_DEVELOPMENT)
  const { afterWork } = findTrackRoute(state.executionPlan?.track)
  if (afterWork === AfterWorkEnum.END) return END
  if (afterWork === AfterWorkEnum.FINALIZE) return TaskExecutionNodeEnum.FINALIZER
  if (afterWork === AfterWorkEnum.REVIEW_IF_CHANGED && state.developerReport?.changedFiles.length === 0) return TaskExecutionNodeEnum.FINALIZER
  return TaskExecutionNodeEnum.REVIEWER
}

export function routeAfterReview(state: TaskExecutionStateType): TaskExecutionNodeEnum | typeof END {
  if (hasBlockingQuestions(state)) return END
  if (state.reviewVerdict?.approved) return buildApprovedDestination(state)
  if (state.reviewRounds >= (state.reviewRoundLimit ?? MAX_REVIEW_ROUNDS)) return TaskExecutionNodeEnum.FINALIZER
  return TaskExecutionNodeEnum.DEVELOPER
}

export function hasBlockingQuestions(state: TaskExecutionStateType): boolean {
  return (state.executionPlan?.blockingQuestions ?? []).length > 0
}

function buildApprovedDestination(state: TaskExecutionStateType): TaskExecutionNodeEnum {
  const { afterApproval } = findTrackRoute(state.executionPlan?.track)
  return afterApproval === AfterApprovalEnum.FINALIZE ? TaskExecutionNodeEnum.FINALIZER : TaskExecutionNodeEnum.DOCUMENTATION
}

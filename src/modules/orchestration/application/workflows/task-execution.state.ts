import { Annotation } from '@langchain/langgraph'
import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import type { DeveloperReportType, DocumentationReportType, ExecutionPlanType, LearningRoadmapReportType, ReviewVerdictType } from '../../../agents/index.js'

export const TaskExecutionState = Annotation.Root({
  taskId: Annotation<string>(),
  trelloCardId: Annotation<string | undefined>(),
  needsProjectPlan: Annotation<boolean>(),
  request: Annotation<string>(),
  workspacePath: Annotation<string>(),
  account: Annotation<AgentAccountEnum>(),
  executionPlan: Annotation<ExecutionPlanType | undefined>(),
  developerReport: Annotation<DeveloperReportType | undefined>(),
  reviewVerdict: Annotation<ReviewVerdictType | undefined>(),
  questionRounds: Annotation<number>({ reducer: (_current, next) => next, default: () => 0 }),
  reviewRounds: Annotation<number>({ reducer: (_current, next) => next, default: () => 0 }),
  // Retomada de uma revisão esgotada ganha novas rodadas a partir das que já aconteceram.
  reviewRoundLimit: Annotation<number | undefined>(),
  documentationReport: Annotation<DocumentationReportType | undefined>(),
  learningRoadmapReport: Annotation<LearningRoadmapReportType | undefined>(),
  finalMessage: Annotation<string>(),
  totalCostUsd: Annotation<number>({ reducer: (current, increment) => current + increment, default: () => 0 }),
})

export type TaskExecutionStateType = typeof TaskExecutionState.State

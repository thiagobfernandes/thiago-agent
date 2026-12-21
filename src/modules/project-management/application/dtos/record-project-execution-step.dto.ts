import { ProjectExecutionStageEnum } from '../../domain/enums/project-execution-stage.enum.js'

export type RecordProjectExecutionStepDTO = {
  executionTaskId: string
  stage: ProjectExecutionStageEnum
  goesToReview?: boolean
  reviewRound?: number
  changedFilesCount?: number
  reviewIssuesCount?: number
  reviewRoundsExhausted?: boolean
  blockingQuestionsCount?: number
  resultSummary?: string
  totalCostUsd?: number
  failureReason?: string
  details?: string[]
  changedFiles?: string[]
  // Cada retomada é uma nova tentativa: o registro de falha ou conclusão dela não pode colidir com o da anterior.
  attempt?: number
}

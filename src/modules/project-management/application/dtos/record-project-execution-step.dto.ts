import { ProjectExecutionStageEnum } from '../../domain/enums/project-execution-stage.enum.js'

// Evento real de transferência técnica (RM-026): a pergunta e a resposta registradas, nunca o raciocínio do modelo.
export type ProjectHandoffStepType = {
  id: string
  question: string
  reason?: string
  outcome?: string
  answer?: string
  evidence: string[]
  effect?: string
}

export type RecordProjectExecutionStepDTO = {
  executionTaskId: string
  stage: ProjectExecutionStageEnum
  goesToReview?: boolean
  reviewRound?: number
  changedFilesCount?: number
  reviewIssuesCount?: number
  reviewRoundsExhausted?: boolean
  blockingQuestionsCount?: number
  // Quem recebe a pergunta quando a execução para esperando uma decisão.
  askedRequesterId?: string
  resultSummary?: string
  totalCostUsd?: number
  failureReason?: string
  details?: string[]
  changedFiles?: string[]
  // Cada retomada é uma nova tentativa: o registro de falha ou conclusão dela não pode colidir com o da anterior.
  attempt?: number
  handoff?: ProjectHandoffStepType
}

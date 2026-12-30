export type ReportWindowType = { from: Date; to: Date }

export type TrafficTotalsType = {
  executions: number
  knownCostUsd: number
  unknownCostExecutions: number
  inputTokens: number
  outputTokens: number
  cacheReadInputTokens: number
  cacheCreationInputTokens: number
  failed: number
  apiRetries: number
}

export type JobCostType = {
  jobId: string
  demandId?: string
  demandCode?: string
  revision?: number
  jobStatus?: string
  reviewApproved?: boolean
  executions: number
  knownCostUsd: number
  unknownCostExecutions: number
  totalTokens: number
  developerRounds: number
  reviewerReturns: number
  reviewerRounds: number
  failedExecutions: number
  budgetStops: number
  apiRetries: number
  durationMs?: number
}

export type DemandCostType = {
  demandId?: string
  demandCode?: string
  jobs: number
  completedJobs: number
  revisions: number[]
  knownCostUsd: number
  unknownCostExecutions: number
  reviewerReturns: number
}

export type AgentModelCostType = {
  agentId: string
  model: string
  conversational: boolean
  executions: number
  knownCostUsd: number
  unknownCostExecutions: number
  failed: number
  durationP50Ms?: number
  durationP90Ms?: number
  turnsP90?: number
  maxRound: number
  inputTokens: number
  outputTokens: number
  cacheReadInputTokens: number
  cacheCreationInputTokens: number
  // Parte do contexto de entrada servida pelo cache (cache read / todo o input). Calculada a partir dos tokens reais do SDK.
  cacheHitRatio?: number
}

export type ToolOutputConsumerType = { agentId: string; toolName: string; executions: number; calls: number; bytes: number; estimatedTokens: number }

export type TokenSavingsType = {
  bashTrimMode?: string
  readGateMode?: string
  repeatReadMode?: string
  measuredExecutions: number
  bashOverLimit: number
  bashEstimatedTokensSaved: number
  readsOverLimit: number
  readsDenied: number
  repeatedReads: number
  repeatEstimatedTokensSaved: number
  hookFailures: number
}

export type TurnLimitType = {
  agentId: string
  maxTurns?: number
  executions: number
  limitReached: number
  overLimit: number
  maxTurnsObserved: number
  turnsP90?: number
}

export type DemandCostIndicatorsType = {
  technicalJobs: number
  completedJobs: number
  incompleteJobs: number
  costPerJobUsd?: number
  costPerCompletedJobUsd?: number
  completedJobsCostUsd: number
  incompleteJobsCostUsd: number
  jobDurationP50Ms?: number
  jobDurationP90Ms?: number
  failedExecutions: number
  reviewerReturns: number
  budgetStops: number
  ownerMessages: number
  conversationalCallsPerMessage?: number
}

export type SkillUsageType = { agentId: string; skillName: string; executionsOpening: number; executions: number }

export type DemandCostReportType = {
  window: { from: string; to: string }
  conversation: TrafficTotalsType
  technical: TrafficTotalsType
  reconciliation: { executionsKnownCostUsd: number; jobsKnownCostUsd: number; matches: boolean }
  indicators: DemandCostIndicatorsType
  demands: DemandCostType[]
  jobs: JobCostType[]
  agents: AgentModelCostType[]
  turnLimits: TurnLimitType[]
  skills: SkillUsageType[]
  // Estimado pelo medidor de ferramentas (tamanho/4); os tokens de agents são os reais informados pelo SDK.
  toolOutputConsumers: ToolOutputConsumerType[]
  tokenSavings: TokenSavingsType[]
}

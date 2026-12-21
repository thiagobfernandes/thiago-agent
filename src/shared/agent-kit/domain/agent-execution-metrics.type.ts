export type AgentTokenUsageType = {
  inputTokens: number
  outputTokens: number
  cacheReadInputTokens: number
  cacheCreationInputTokens: number
}

export type AgentExecutionMetricsType = {
  durationMs: number
  durationApiMs: number
  turns: number
  tokenUsage: AgentTokenUsageType
  estimatedCostUsd: number
  metadata: Record<string, unknown>
}

export const EMPTY_TOKEN_USAGE: AgentTokenUsageType = { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 }

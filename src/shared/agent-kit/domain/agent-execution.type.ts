import { AgentAccountEnum } from './agent-account.enum.js'

export type AgentExecutionInputType = {
  prompt: string
  taskId?: string
  workspacePath?: string
  sessionId?: string
  account?: AgentAccountEnum
  // Interrompe a chamada em andamento (só no runtime Claude).
  abortController?: AbortController
}

export type AgentExecutionResultType<Output> = {
  output: Output
  executionId: string
  sessionId: string
  costUsd: number
  turns: number
  durationMs: number
}

export type AgentRunContextType = {
  taskId?: string
  workspacePath?: string
  sessionId?: string
  account?: AgentAccountEnum
  abortController?: AbortController
}

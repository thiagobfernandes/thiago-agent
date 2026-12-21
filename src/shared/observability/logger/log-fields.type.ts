import { LogEventEnum } from './log-event.enum.js'

export type LogFieldsType = {
  event: LogEventEnum
  message?: string
  taskId?: string
  sessionId?: string
  executionId?: string
  agentId?: string
  agentRole?: string
  provider?: string
  model?: string
  status?: string
  durationMs?: number
  error?: unknown
  [field: string]: unknown
}

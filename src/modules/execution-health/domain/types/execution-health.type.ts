import type { ExecutionConditionEnum } from '../enums/execution-condition.enum.js'
import type { ExecutionRecoveryActionEnum } from '../enums/execution-recovery-action.enum.js'

export type AgentActivityType = {
  executionId: string
  agentRole: string
  status: string
  model?: string
  startedAt: Date
  heartbeatAt?: Date
  progressAt?: Date
  taskCode?: string
}

export type ExecutionSnapshotType = {
  executionTaskId?: string
  executionStatus?: string
  createdAt?: Date
  startedAt?: Date
  updatedAt?: Date
  attempt: number
  projectTaskId?: string
  code?: string
  title?: string
  taskStatus?: string
  blockedReason?: string
  taskType?: string
  operationCategory?: string
  projectId?: string
  projectName?: string
  account?: string
  cardSyncPending: boolean
  cardSyncError?: string
  lastStepKey?: string
  lastStepAt?: Date
  agent?: AgentActivityType
  recoveries: number
  lastRecoveryAt?: Date
  legacyAnswerTruncated: boolean
}

export type ExecutionHealthLimitsType = {
  queueGraceMs: number
  heartbeatStaleMs: number
  noProgressMs: number
  noProgressByRole: Record<string, number>
}

export type ExecutionHealthType = { condition: ExecutionConditionEnum; since?: Date }

export type ExecutionRecoveryType = {
  id: string
  executionTaskId: string
  projectTaskId?: string
  action: ExecutionRecoveryActionEnum
  attempt: number
  reason: string
  createdAt: Date
}

// Material da versão completa: o plano exibido e o que cada etapa da última execução entregou.
export type TaskDetailsType = {
  code: string
  title: string
  objective?: string
  taskStatus: string
  planText?: string
  steps: { nodeKey: string; result: Record<string, unknown> }[]
}

export type TimelineEntryType = { at: Date; summary: string }

export type ExecutionCostType = {
  label: string
  executions: number
  tokens: number
  cacheReadTokens: number
  knownCostUsd: number
  unknownCostExecutions: number
}

export enum CostDimensionEnum {
  ACCOUNT = 'account',
  PROJECT = 'project',
  DEMAND = 'demand',
  TASK = 'task',
  EXECUTION = 'execution',
  AGENT = 'agent',
  PROVIDER = 'provider',
  MODEL = 'model',
  OPERATION = 'operation',
}

export type ExecutionCostQueryType = { since: Date; until: Date; dimension: CostDimensionEnum; projectTaskId?: string }

export type FlowMetricsType = {
  finishedTasks: number
  deliveredTasks: number
  reworkedTasks: number
  answeredDecisions: number
  averageHumanWaitMs?: number
}

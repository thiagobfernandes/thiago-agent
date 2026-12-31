export type StudioProjectType = {
  id: string
  slug: string
  name: string
  category: string
  status: string
  openTasks: number
  awaitingApproval: number
  blocked: number
}

export type StudioTaskType = {
  revision?: string
  assignedAgent?: string
  progress?: string
  matchingTotal?: number
  id: string
  code: string
  title: string
  status: string
  type: string
  priority: string
  projectSlug: string
  projectName: string
  demandCode?: string
  operationCategory?: string
  blockedReason?: string
  executionStatus?: string
  currentAgent?: string
  currentAgentStatus?: string
  totalCostUsd?: number
  createdAt: Date
  updatedAt: Date
}

export type StudioAgentRunType = {
  project?: string
  id: string
  executionTaskId?: string
  taskCode?: string
  agentId: string
  agentRole: string
  provider: string
  model?: string
  status: string
  startedAt: Date
  finishedAt?: Date
  durationMs?: number
  turns?: number
  totalTokens?: number
  // Ausente quando o custo não foi registrado: nunca vira zero.
  costUsd?: number
  errorMessage?: string
}

export type StudioExecutionType = {
  id: string
  position: number
  status: string
  result?: string
  failureReason?: string
  totalCostUsd?: number
  startedAt?: Date
  finishedAt?: Date
  steps: { nodeKey: string; createdAt: Date }[]
  agentRuns: StudioAgentRunType[]
}

export type StudioDecisionType = {
  id: string
  taskCode: string
  taskTitle: string
  projectSlug: string
  questionVersion: number
  question: string
  options: string[]
  status: string
  response?: string
  createdAt: Date
  answeredAt?: Date
}

export type StudioPlanType = {
  revision: number
  author?: string
  reason?: string
  planText: string
  shownAt?: Date
  approvedAt?: Date
}

export type StudioActivityType = {
  type: string
  summary?: string
  createdAt: Date
}

export type StudioTaskDetailType = StudioTaskType & {
  objective?: string
  description?: string
  resultSummary?: string
  acceptanceCriteria: string[]
  plan?: StudioPlanType
  executions: StudioExecutionType[]
  decisions: StudioDecisionType[]
  activities: StudioActivityType[]
  demandTasks: StudioTaskType[]
}

export type StudioApprovalType = {
  code: string
  title: string
  projectSlug: string
  projectName: string
  tasks: number
  plan?: StudioPlanType
  updatedAt: Date
}

export type StudioInboxType = {
  decisions: StudioDecisionType[]
  approvals: StudioApprovalType[]
  blocked: StudioTaskType[]
}

export type StudioMessageType = {
  commandId?: string
  turnStatus?: string
  demandCode?: string
  demandStatus?: string
  runsTruncated?: boolean
  linkedRuns?: StudioAgentRunType[]
  id: string
  role: string
  text: string
  taskId?: string
  createdAt: Date
}

export type StudioAgentType = {
  agentId: string
  agentRole: string
  executions: number
  failures: number
  running: number
  totalTokens: number
  costUsd: number
  unknownCostExecutions: number
  lastRunAt?: Date
  models: string[]
}

export type StudioOverviewType = {
  running: StudioAgentRunType[]
  recentFailures: StudioAgentRunType[]
  pendingDecisions: number
  awaitingApproval: number
  blockedTasks: number
  activeTasks: number
  todayExecutions: number
  todayCostUsd: number
  todayUnknownCostExecutions: number
}

export type StudioTaskFilterType = {
  offset?: number
  projectSlug?: string
  statuses?: string[]
  limit: number
}

export type StudioAgentRunFilterType = {
  agentId?: string
  status?: string
  limit: number
}

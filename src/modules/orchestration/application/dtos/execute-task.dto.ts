export type ExecuteTaskDTO = {
  taskId: string
  retryCount?: number
  pausedForUsageLimit?: boolean
  resumeRequested?: boolean
  reopenReview?: boolean
  workspacePath: string
}

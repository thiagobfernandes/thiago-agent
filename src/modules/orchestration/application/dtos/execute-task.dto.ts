export type ExecuteTaskDTO = {
  taskId: string
  retryCount?: number
  pausedForUsageLimit?: boolean
  workspacePath: string
}

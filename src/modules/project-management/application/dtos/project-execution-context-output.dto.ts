import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'

export type ProjectExecutionContextOutputDTO = {
  projectId: string
  projectName: string
  taskCode: string
  account: AgentAccountEnum
  workspacePath?: string
  contextText: string
  taskBudgetUsd?: number
  monthlyBudgetUsd?: number
  monthSpentUsd: number
}

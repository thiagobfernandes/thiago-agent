import { DateRangeFilterType } from '../../domain/types/find-many-options.type.js'
import { AgentExecutionStatusEnum } from './agent-execution-status.enum.js'
import { AgentProviderEnum } from './agent-provider.enum.js'
import { AgentRoleEnum } from './agent-role.enum.js'

export type AgentExecutionFilterType = {
  taskId?: string | string[]
  sessionId?: string
  agentId?: string | string[]
  agentRole?: AgentRoleEnum | AgentRoleEnum[]
  provider?: AgentProviderEnum
  model?: string
  status?: AgentExecutionStatusEnum | AgentExecutionStatusEnum[]
  startedAt?: DateRangeFilterType
}

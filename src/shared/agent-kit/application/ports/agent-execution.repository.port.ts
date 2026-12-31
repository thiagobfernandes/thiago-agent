import { RepositoryPort } from '../../../domain/ports/repository.port.js'
import { AgentExecutionEventEntity } from '../../domain/agent-execution-event.entity.js'
import { AgentExecutionFilterType } from '../../domain/agent-execution-filter.type.js'
import { AgentExecutionEntity } from '../../domain/agent-execution.entity.js'

export abstract class AgentExecutionRepositoryPort extends RepositoryPort<AgentExecutionEntity, AgentExecutionFilterType> {
  appendAction?(id: string, action: ReturnType<typeof import('../../domain/activity.js').activity>): Promise<void>
  abstract appendEvent(agentExecutionEventEntity: AgentExecutionEventEntity): Promise<void>
  // Presença (processo vivo) e progresso (o agente produziu algo) são sinais separados.
  abstract recordSignal(executionId: string, agentExecutionSignal: AgentExecutionSignalType): Promise<void>
}

export type AgentExecutionSignalType = { heartbeatAt: Date; progressAt?: Date }

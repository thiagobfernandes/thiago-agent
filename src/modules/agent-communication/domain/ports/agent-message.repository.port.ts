import { RepositoryPort } from '../../../../shared/domain/ports/repository.port.js'
import { AgentMessageEntity } from '../entities/agent-message.entity.js'
import { AgentMessageFilterType } from '../types/agent-message-filter.type.js'

export abstract class AgentMessageRepositoryPort extends RepositoryPort<AgentMessageEntity, AgentMessageFilterType> {
  abstract existsByDedupeKey(dedupeKey: string): Promise<boolean>
  abstract countByCorrelation(correlationId: string): Promise<number>
  abstract countBetween(correlationId: string, firstAgentId: string, secondAgentId: string): Promise<number>
}

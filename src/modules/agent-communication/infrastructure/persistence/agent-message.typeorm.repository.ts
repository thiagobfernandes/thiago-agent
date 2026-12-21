import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../../shared/infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { AgentMessageEntity } from '../../domain/entities/agent-message.entity.js'
import { AgentMessageRepositoryPort } from '../../domain/ports/agent-message.repository.port.js'
import { AgentMessageFilterType } from '../../domain/types/agent-message-filter.type.js'
import { AgentMessageOrmEntity } from './agent-message.orm-entity.js'

@Injectable()
export class AgentMessageTypeormRepository
  extends BaseRepository<AgentMessageOrmEntity, AgentMessageEntity, AgentMessageFilterType>
  implements AgentMessageRepositoryPort
{
  protected readonly resourceName = 'AgentMessage'
  protected readonly resourceLabel = 'Mensagem de agente'

  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, AgentMessageOrmEntity)
  }

  async existsByDedupeKey(dedupeKey: string): Promise<boolean> {
    return this.repository.existsBy({ dedupeKey })
  }

  async countByCorrelation(correlationId: string): Promise<number> {
    return this.repository.countBy({ correlationId })
  }

  async countBetween(correlationId: string, firstAgentId: string, secondAgentId: string): Promise<number> {
    return this.repository.count({
      where: [
        { correlationId, senderAgentId: firstAgentId, recipientAgentId: secondAgentId },
        { correlationId, senderAgentId: secondAgentId, recipientAgentId: firstAgentId },
      ],
    })
  }
}

import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../../shared/infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ConversationEntity } from '../../domain/entities/conversation.entity.js'
import { ConversationRepositoryPort } from '../../domain/ports/conversation.repository.port.js'
import { ConversationFilterType } from '../../domain/types/conversation-filter.type.js'
import { ConversationOrmEntity } from './conversation.orm-entity.js'

@Injectable()
export class ConversationTypeormRepository
  extends BaseRepository<ConversationOrmEntity, ConversationEntity, ConversationFilterType>
  implements ConversationRepositoryPort
{
  protected readonly resourceName = 'Conversation'
  protected readonly resourceLabel = 'Conversa'

  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, ConversationOrmEntity)
  }
}

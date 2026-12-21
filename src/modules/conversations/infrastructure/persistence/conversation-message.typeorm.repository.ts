import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../../shared/infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'
import { ConversationMessageRepositoryPort } from '../../domain/ports/conversation-message.repository.port.js'
import { ConversationMessageFilterType } from '../../domain/types/conversation-message-filter.type.js'
import { ConversationMessageOrmEntity } from './conversation-message.orm-entity.js'

@Injectable()
export class ConversationMessageTypeormRepository
  extends BaseRepository<ConversationMessageOrmEntity, ConversationMessageEntity, ConversationMessageFilterType>
  implements ConversationMessageRepositoryPort
{
  protected readonly resourceName = 'ConversationMessage'
  protected readonly resourceLabel = 'Mensagem'

  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, ConversationMessageOrmEntity)
  }
}

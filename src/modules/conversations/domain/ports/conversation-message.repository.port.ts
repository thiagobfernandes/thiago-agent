import { RepositoryPort } from '../../../../shared/domain/ports/repository.port.js'
import { ConversationMessageEntity } from '../entities/conversation-message.entity.js'
import { ConversationMessageFilterType } from '../types/conversation-message-filter.type.js'

export abstract class ConversationMessageRepositoryPort extends RepositoryPort<ConversationMessageEntity, ConversationMessageFilterType> {}

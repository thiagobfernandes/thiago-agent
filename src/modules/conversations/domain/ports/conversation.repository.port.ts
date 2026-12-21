import { RepositoryPort } from '../../../../shared/domain/ports/repository.port.js'
import { ConversationEntity } from '../entities/conversation.entity.js'
import { ConversationFilterType } from '../types/conversation-filter.type.js'

export abstract class ConversationRepositoryPort extends RepositoryPort<ConversationEntity, ConversationFilterType> {}

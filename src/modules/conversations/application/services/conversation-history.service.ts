import { Injectable } from '@nestjs/common'
import { ConversationEntity } from '../../domain/entities/conversation.entity.js'
import { ConversationMessageEntity, CreateConversationMessagePropsType } from '../../domain/entities/conversation-message.entity.js'
import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'
import { ConversationRepositoryPort } from '../../domain/ports/conversation.repository.port.js'
import { ConversationMessageRepositoryPort } from '../../domain/ports/conversation-message.repository.port.js'
import type { ConversationSummaryMarkerType } from '../../domain/types/conversation-summary.type.js'

export const MAX_HISTORY_MESSAGES = 20

@Injectable()
export class ConversationHistoryService {
  constructor(
    private readonly conversationRepository: ConversationRepositoryPort,
    private readonly conversationMessageRepository: ConversationMessageRepositoryPort,
  ) {}

  async findConversation(channel: ConversationChannelEnum, requesterId: string): Promise<ConversationEntity | undefined> {
    const [conversationEntities] = await this.conversationRepository.findMany({ filter: { channel, requesterId }, page: 1, pageSize: 1 })
    return conversationEntities[0]
  }

  async findOrCreateConversation(channel: ConversationChannelEnum, requesterId: string): Promise<ConversationEntity> {
    const conversationEntity = await this.findConversation(channel, requesterId)
    return conversationEntity ?? this.conversationRepository.save(ConversationEntity.create({ channel, requesterId }))
  }

  // Busca as mais novas e devolve em ordem cronológica, que é como o agente lê o histórico.
  async findRecentMessages(conversationId: string): Promise<ConversationMessageEntity[]> {
    const [conversationMessageEntities] = await this.conversationMessageRepository.findMany({
      filter: { conversationId },
      order: { createdAt: 'DESC' },
      page: 1,
      pageSize: MAX_HISTORY_MESSAGES,
    })
    return conversationMessageEntities.reverse()
  }

  // Mensagens depois da marca do último resumo, mais antigas primeiro. `>=` no horário e corte pelo id evitam perder a
  // mensagem gravada no mesmo milissegundo da marca.
  async findMessagesAfter(conversationId: string, marker: ConversationSummaryMarkerType | undefined, limit: number): Promise<ConversationMessageEntity[]> {
    const [conversationMessageEntities] = await this.conversationMessageRepository.findMany({
      filter: { conversationId, createdAt: marker ? { from: marker.toMessageAt } : undefined },
      order: { createdAt: 'ASC' },
      page: 1,
      pageSize: limit + 1,
    })
    const markerIndex = marker ? conversationMessageEntities.findIndex((conversationMessageEntity) => conversationMessageEntity.id === marker.toMessageId) : -1
    return conversationMessageEntities.slice(markerIndex + 1, markerIndex + 1 + limit)
  }

  async saveConversation(conversationEntity: ConversationEntity): Promise<ConversationEntity> {
    return this.conversationRepository.save(conversationEntity)
  }

  async findMessageById(conversationMessageId: string): Promise<ConversationMessageEntity> {
    return this.conversationMessageRepository.findOneById(conversationMessageId)
  }

  async appendMessage(createConversationMessageProps: CreateConversationMessagePropsType): Promise<ConversationMessageEntity> {
    return this.conversationMessageRepository.save(ConversationMessageEntity.create(createConversationMessageProps))
  }
}

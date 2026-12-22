import { ConversationActionEnum } from '../../../agents/index.js'
import type { ConversationDecisionType } from '../../../agents/index.js'
import { ConversationEntity } from '../../domain/entities/conversation.entity.js'
import { ConversationStatusEnum } from '../../domain/enums/conversation-status.enum.js'

export class ConversationReplyDTO {
  conversationId!: string
  action!: ConversationActionEnum
  reply!: string
  conversationStatus!: ConversationStatusEnum
  taskId?: string
  // Evento de entrada que gerou a resposta: confirmar o envio com ConfirmReplySentUseCase.
  eventId?: string
  // Entrega repetida de um evento já respondido: nada a enviar.
  duplicate?: boolean

  static duplicate(conversationEntity: ConversationEntity): ConversationReplyDTO {
    const conversationReplyDTO = new ConversationReplyDTO()
    conversationReplyDTO.conversationId = conversationEntity.id
    conversationReplyDTO.action = ConversationActionEnum.REPLY
    conversationReplyDTO.reply = ''
    conversationReplyDTO.conversationStatus = conversationEntity.status
    conversationReplyDTO.duplicate = true
    return conversationReplyDTO
  }

  static fromDecision(conversationEntity: ConversationEntity, conversationDecision: ConversationDecisionType, taskId?: string): ConversationReplyDTO {
    const conversationReplyDTO = new ConversationReplyDTO()
    conversationReplyDTO.conversationId = conversationEntity.id
    conversationReplyDTO.action = conversationDecision.action
    conversationReplyDTO.reply = conversationDecision.reply
    conversationReplyDTO.conversationStatus = conversationEntity.status
    conversationReplyDTO.taskId = taskId
    return conversationReplyDTO
  }
}

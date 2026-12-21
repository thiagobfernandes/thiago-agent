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

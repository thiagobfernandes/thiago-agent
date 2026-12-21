import { ConversationMessageRoleEnum } from '../enums/conversation-message-role.enum.js'

export type ConversationMessageFilterType = {
  conversationId?: string
  role?: ConversationMessageRoleEnum
  taskId?: string
  createdAt?: Date
}

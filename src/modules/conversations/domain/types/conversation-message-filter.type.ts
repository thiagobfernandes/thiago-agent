import type { DateRangeFilterType } from '../../../../shared/domain/types/find-many-options.type.js'
import { ConversationMessageRoleEnum } from '../enums/conversation-message-role.enum.js'

export type ConversationMessageFilterType = {
  conversationId?: string
  role?: ConversationMessageRoleEnum
  taskId?: string
  createdAt?: Date | DateRangeFilterType
}

import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'

export type HandleConversationMessageDTO = {
  channel: ConversationChannelEnum
  requesterId: string
  text: string
  ownerMessageId?: string
}

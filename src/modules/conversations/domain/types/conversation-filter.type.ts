import { ConversationChannelEnum } from '../enums/conversation-channel.enum.js'

export type ConversationFilterType = {
  channel?: ConversationChannelEnum
  requesterId?: string
}

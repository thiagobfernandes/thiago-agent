import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'

export type ConfirmReplySentDTO = {
  channel: ConversationChannelEnum
  requesterId: string
  eventId: string
}

import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'

export type RecordAssistantMessageDTO = {
  channel: ConversationChannelEnum
  requesterId: string
  text: string
  taskId?: string
}

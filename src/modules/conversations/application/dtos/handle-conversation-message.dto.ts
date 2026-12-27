import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'

export type HandleConversationMessageDTO = {
  channel: ConversationChannelEnum
  requesterId: string
  text: string
  // Id estável do evento no canal (id da mensagem do WhatsApp). Chave da deduplicação de entregas repetidas.
  eventId?: string
  sentAt?: Date
  ownerMessageId?: string
  quotedText?: string
}

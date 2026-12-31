import { ConversationChannelEnum } from '../enums/conversation-channel.enum.js'
import { InboundEventStatusEnum } from '../enums/inbound-event-status.enum.js'

// Identidade do evento de transporte (o id da mensagem no canal), separada da demanda e da execução.
export type InboundEventKeyType = {
  channel: ConversationChannelEnum
  requesterId: string
  eventId: string
}

export type InboundEventType = InboundEventKeyType & {
  status: InboundEventStatusEnum
  claimedBy: string
  claimedAt: Date
  requestMessageId?: string
  replyMessageId?: string
  studioDemandId?: string
}

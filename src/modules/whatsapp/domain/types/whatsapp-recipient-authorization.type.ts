import { WhatsAppRecipientRejectionEnum } from '../enums/whatsapp-recipient-rejection.enum.js'

// isRequesterChat: o destino é o próprio solicitante, então o envio volta ao chat de quem pediu.
export type WhatsAppRecipientAuthorizationType =
  { recipientJid: string; isRequesterChat: boolean } | { rejectionReason: WhatsAppRecipientRejectionEnum; recipientPhoneSuffix: string }

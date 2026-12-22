export type WhatsAppIncomingMessageType = {
  messageId: string
  chatJid: string
  senderPhone?: string
  text: string
  // Horário de envio informado pelo WhatsApp (precisão de segundos).
  sentAt?: Date
}

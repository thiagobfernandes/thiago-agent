export type WhatsAppIncomingAudioType = {
  mimetype?: string
  // Tamanho informado pelo WhatsApp; o real só se sabe depois do download.
  declaredBytes?: number
  // Preguiçoso: só baixa depois da allowlist, para não puxar mídia de remetente desconhecido.
  download: () => Promise<Buffer>
}

// Chega com texto ou com áudio; sem nenhum dos dois a mensagem nem é entregue.
export type WhatsAppIncomingMessageType = {
  messageId: string
  chatJid: string
  senderPhone?: string
  text?: string
  audio?: WhatsAppIncomingAudioType
  // Texto da mensagem citada, quando o remetente responde a uma mensagem específica.
  quotedText?: string
  // Horário de envio informado pelo WhatsApp (precisão de segundos).
  sentAt?: Date
}

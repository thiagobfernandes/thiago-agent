export type WhatsAppIncomingAudioType = {
  mimetype?: string
  // Tamanho informado pelo WhatsApp; o real só se sabe depois do download.
  declaredBytes?: number
  // Preguiçoso: só baixa depois da allowlist, para não puxar mídia de remetente desconhecido.
  download: () => Promise<Buffer>
}

export type WhatsAppIncomingDocumentType = {
  fileName: string
  declaredBytes?: number
  // Preguiçoso como o áudio: só baixa depois da allowlist.
  download: () => Promise<Buffer>
}

// Chega com texto, áudio ou documento (a legenda vem em text); sem nenhum deles a mensagem nem é entregue.
export type WhatsAppIncomingMessageType = {
  messageId: string
  chatJid: string
  senderPhone?: string
  text?: string
  audio?: WhatsAppIncomingAudioType
  document?: WhatsAppIncomingDocumentType
  // Texto da mensagem citada, quando o remetente responde a uma mensagem específica.
  quotedText?: string
  // Horário de envio informado pelo WhatsApp (precisão de segundos).
  sentAt?: Date
}

export type SendWhatsAppMessageDTO = {
  chatJid: string
  text: string
  // Só dígitos com DDI e DDD; ausente = a mensagem vai para o próprio chatJid.
  recipientPhone?: string
}

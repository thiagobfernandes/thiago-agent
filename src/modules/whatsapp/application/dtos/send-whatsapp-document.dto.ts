export type SendWhatsAppDocumentDTO = {
  // Chat do solicitante: recebe o documento por padrão e os avisos de recusa.
  chatJid: string
  filePath: string
  fileName: string
  caption?: string
  // Outro contato (só dígitos, com DDI e DDD) que deve receber o documento a pedido do dono.
  recipientPhone?: string
}

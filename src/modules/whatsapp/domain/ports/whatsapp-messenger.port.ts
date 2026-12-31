export abstract class WhatsAppMessengerPort {
  abstract sendText(chatJid: string, text: string): Promise<void>
  abstract resolveChatJid(phone: string): Promise<string | undefined>
  abstract resolvePhone(chatJid: string): Promise<string | undefined>
  // JID da conversa individual com o número: o LID, quando o WhatsApp já o mapeou, senão o JID do número.
  abstract resolveConversationJid(phone: string): Promise<string | undefined>
  // rejectionNoticeChatJid: quem recebe o aviso de arquivo inválido (o solicitante), quando o documento vai para outro contato.
  abstract sendDocument(chatJid: string, filePath: string, fileName: string, caption?: string, rejectionNoticeChatJid?: string): Promise<void>
}

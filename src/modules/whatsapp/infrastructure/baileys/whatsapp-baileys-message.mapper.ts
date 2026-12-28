import { isLidUser, isPnUser, jidDecode } from '@whiskeysockets/baileys'
import type { WAMessage, WAMessageKey } from '@whiskeysockets/baileys'

export type WhatsAppBaileysAudioType = { mimetype?: string; declaredBytes?: number }

export type WhatsAppBaileysDocumentType = { fileName: string; caption?: string; declaredBytes?: number }

const UNNAMED_DOCUMENT = 'documento'

export class WhatsAppBaileysMessageMapper {
  // Só conversas individuais: grupos, status e canais não viram task.
  static isProcessableMessage(waMessage: WAMessage): boolean {
    const remoteJid = waMessage.key.remoteJid
    if (waMessage.key.fromMe || !waMessage.key.id || !remoteJid) return false
    return Boolean(isPnUser(remoteJid) || isLidUser(remoteJid))
  }

  static extractText(waMessage: WAMessage): string | undefined {
    const text = waMessage.message?.conversation ?? waMessage.message?.extendedTextMessage?.text
    return text?.trim() || undefined
  }

  // Resposta citando uma mensagem: diz sem dúvida a qual pergunta o dono está respondendo. Vale também para áudio.
  static extractQuotedText(waMessage: WAMessage): string | undefined {
    const contextInfo = waMessage.message?.extendedTextMessage?.contextInfo ?? waMessage.message?.audioMessage?.contextInfo
    const quotedMessage = contextInfo?.quotedMessage
    return (quotedMessage?.conversation ?? quotedMessage?.extendedTextMessage?.text)?.trim() || undefined
  }

  // Nota de voz e áudio encaminhado chegam como audioMessage; em conversa temporária, dentro de ephemeralMessage.
  // fileLength vem como number ou Long (protobuf).
  static extractAudio(waMessage: WAMessage): WhatsAppBaileysAudioType | undefined {
    const audioMessage = waMessage.message?.audioMessage ?? waMessage.message?.ephemeralMessage?.message?.audioMessage
    if (!audioMessage) return undefined
    const declaredBytes = Number(audioMessage.fileLength ?? 0)
    return { mimetype: audioMessage.mimetype ?? undefined, declaredBytes: declaredBytes > 0 ? declaredBytes : undefined }
  }

  // Com legenda, o documento vem dentro de documentWithCaptionMessage; em conversa temporária, dentro de ephemeralMessage.
  static extractDocument(waMessage: WAMessage): WhatsAppBaileysDocumentType | undefined {
    const message = waMessage.message?.ephemeralMessage?.message ?? waMessage.message
    const documentMessage = message?.documentMessage ?? message?.documentWithCaptionMessage?.message?.documentMessage
    if (!documentMessage) return undefined
    const declaredBytes = Number(documentMessage.fileLength ?? 0)
    return {
      fileName: documentMessage.fileName?.trim() || documentMessage.title?.trim() || UNNAMED_DOCUMENT,
      caption: documentMessage.caption?.trim() || undefined,
      declaredBytes: declaredBytes > 0 ? declaredBytes : undefined,
    }
  }

  // messageTimestamp vem em segundos, como number ou Long (protobuf).
  static extractSentAt(waMessage: WAMessage): Date | undefined {
    const seconds = Number(waMessage.messageTimestamp ?? 0)
    return seconds > 0 ? new Date(seconds * 1000) : undefined
  }

  // Com LID o número real vem em remoteJidAlt; sem ele o adapter consulta o mapeamento LID → número.
  static findPhoneJid(waMessageKey: WAMessageKey): string | undefined {
    return [waMessageKey.remoteJid, waMessageKey.remoteJidAlt].find((jid): jid is string => Boolean(jid && isPnUser(jid)))
  }

  static extractPhone(phoneJid: string): string | undefined {
    return jidDecode(phoneJid)?.user
  }
}

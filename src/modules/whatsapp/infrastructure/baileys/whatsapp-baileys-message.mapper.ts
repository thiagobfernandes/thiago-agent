import { isLidUser, isPnUser, jidDecode } from '@whiskeysockets/baileys'
import type { WAMessage, WAMessageKey } from '@whiskeysockets/baileys'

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

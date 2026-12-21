import { Injectable } from '@nestjs/common'
import { buildBrazilianPhoneVariants, isSamePhone, normalizePhoneDigits } from '../../domain/brazilian-phone.normalizer.js'
import { WhatsAppRecipientRejectionEnum } from '../../domain/enums/whatsapp-recipient-rejection.enum.js'
import { WhatsAppAccessPolicyPort } from '../../domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import { WhatsAppRecipientAuthorizationType } from '../../domain/types/whatsapp-recipient-authorization.type.js'

const VISIBLE_PHONE_DIGITS = 4

// Decide para onde vai um envio com recipientPhone; não loga nem envia nada, só autoriza.
@Injectable()
export class WhatsAppRecipientAuthorizerService {
  constructor(
    private readonly whatsAppMessenger: WhatsAppMessengerPort,
    private readonly whatsAppAccessPolicy: WhatsAppAccessPolicyPort,
  ) {}

  async authorize(chatJid: string, rawRecipientPhone: string): Promise<WhatsAppRecipientAuthorizationType> {
    const recipientPhone = normalizePhoneDigits(rawRecipientPhone)
    const requesterPhone = await this.whatsAppMessenger.resolvePhone(chatJid)
    if (requesterPhone && isSamePhone(requesterPhone, recipientPhone)) return { recipientJid: chatJid, isRequesterChat: true }
    if (!requesterPhone || !this.whatsAppAccessPolicy.isOwner(requesterPhone)) return this.reject(recipientPhone, this.buildNonOwnerRejection(recipientPhone))
    return this.authorizeOwnerRecipient(recipientPhone)
  }

  // O dono manda para qualquer número, inclusive protegidos, desde que exista no WhatsApp.
  private async authorizeOwnerRecipient(recipientPhone: string): Promise<WhatsAppRecipientAuthorizationType> {
    const recipientJid = await this.resolveRecipientJid(recipientPhone)
    if (!recipientJid) return this.reject(recipientPhone, WhatsAppRecipientRejectionEnum.RECIPIENT_NOT_ON_WHATSAPP)
    return { recipientJid, isRequesterChat: false }
  }

  // Protegido tem precedência: é o motivo mais específico para quem não é o dono.
  private buildNonOwnerRejection(recipientPhone: string): WhatsAppRecipientRejectionEnum {
    if (this.whatsAppAccessPolicy.isProtectedRecipient(recipientPhone)) return WhatsAppRecipientRejectionEnum.RECIPIENT_PROTECTED
    return WhatsAppRecipientRejectionEnum.REQUESTER_NOT_OWNER
  }

  // Celular BR pode estar no WhatsApp com ou sem o nono dígito: vale o primeiro JID que o WhatsApp confirmar.
  private async resolveRecipientJid(recipientPhone: string): Promise<string | undefined> {
    for (const phoneVariant of buildBrazilianPhoneVariants(recipientPhone)) {
      const recipientJid = await this.whatsAppMessenger.resolveChatJid(phoneVariant)
      if (recipientJid) return recipientJid
    }
    return undefined
  }

  // Só o final do número sai daqui, para log e aviso ao solicitante.
  private reject(recipientPhone: string, rejectionReason: WhatsAppRecipientRejectionEnum): WhatsAppRecipientAuthorizationType {
    return { rejectionReason, recipientPhoneSuffix: recipientPhone.slice(-VISIBLE_PHONE_DIGITS) }
  }
}

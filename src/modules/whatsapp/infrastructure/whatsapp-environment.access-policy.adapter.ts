import { Injectable } from '@nestjs/common'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { isSamePhone } from '../domain/brazilian-phone.normalizer.js'
import { WhatsAppAccessPolicyPort } from '../domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppEnvironmentSchema } from './whatsapp-environment.schema.js'

const PHONE_LIST_SEPARATOR = ','

@Injectable()
export class WhatsAppEnvironmentAccessPolicyAdapter extends WhatsAppAccessPolicyPort {
  private readonly environment = createEnvironment(WhatsAppEnvironmentSchema)
  private readonly allowedPhones = splitPhoneList(this.environment.WHATSAPP_ALLOWED_PHONES)
  private readonly protectedPhones = buildProtectedPhones(this.environment.WHATSAPP_PROTECTED_PHONES, this.environment.WHATSAPP_OWNER_PHONE)

  // O WhatsApp pode entregar o celular BR sem o nono dígito, mesmo que a lista tenha a forma com ele.
  isAllowedSender(senderPhone: string): boolean {
    return this.allowedPhones.some((allowedPhone) => isSamePhone(allowedPhone, senderPhone))
  }

  // Sem dono configurado, ninguém pode pedir envio a terceiros.
  isOwner(phone: string): boolean {
    if (!this.environment.WHATSAPP_OWNER_PHONE) return false
    return isSamePhone(this.environment.WHATSAPP_OWNER_PHONE, phone)
  }

  findOwnerPhone(): string | undefined {
    return this.environment.WHATSAPP_OWNER_PHONE || undefined
  }

  // Celular BR vale com ou sem o nono dígito.
  isProtectedRecipient(phone: string): boolean {
    return this.protectedPhones.some((protectedPhone) => isSamePhone(protectedPhone, phone))
  }
}

// O dono é sempre protegido, mesmo que não esteja na lista configurada.
function buildProtectedPhones(rawProtectedPhones: string, ownerPhone: string): string[] {
  const protectedPhones = splitPhoneList(rawProtectedPhones)
  return ownerPhone ? [...protectedPhones, ownerPhone] : protectedPhones
}

function splitPhoneList(rawValue: string): string[] {
  return rawValue
    .split(PHONE_LIST_SEPARATOR)
    .map((phone) => phone.trim())
    .filter((phone) => phone.length > 0)
}

export abstract class WhatsAppAccessPolicyPort {
  abstract isAllowedSender(senderPhone: string): boolean
  abstract isOwner(phone: string): boolean
  abstract findOwnerPhone(): string | undefined
  abstract isProtectedRecipient(phone: string): boolean
}

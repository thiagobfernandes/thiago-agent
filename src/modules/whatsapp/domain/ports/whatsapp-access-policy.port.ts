export abstract class WhatsAppAccessPolicyPort {
  abstract isAllowedSender(senderPhone: string): boolean
  abstract isOwner(phone: string): boolean
  abstract isProtectedRecipient(phone: string): boolean
}

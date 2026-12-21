export enum WhatsAppRecipientRejectionEnum {
  REQUESTER_NOT_OWNER = 'requester_not_owner',
  RECIPIENT_PROTECTED = 'recipient_protected',
  RECIPIENT_NOT_ON_WHATSAPP = 'recipient_not_on_whatsapp',
}

export const WHATSAPP_RECIPIENT_REJECTION_TEXTS: Record<WhatsAppRecipientRejectionEnum, string> = {
  [WhatsAppRecipientRejectionEnum.REQUESTER_NOT_OWNER]: 'só o dono pode me pedir pra mandar arquivo pra outra pessoa, mas se quiser eu mando pra você mesmo',
  [WhatsAppRecipientRejectionEnum.RECIPIENT_PROTECTED]: 'esse número é protegido e não recebe arquivo a pedido de outras pessoas',
  [WhatsAppRecipientRejectionEnum.RECIPIENT_NOT_ON_WHATSAPP]: 'não achei esse número no WhatsApp',
}

export const WHATSAPP_MESSAGE_RECIPIENT_REJECTION_TEXTS: Record<WhatsAppRecipientRejectionEnum, string> = {
  [WhatsAppRecipientRejectionEnum.REQUESTER_NOT_OWNER]: 'só o dono pode me pedir pra mandar mensagem pra outra pessoa',
  [WhatsAppRecipientRejectionEnum.RECIPIENT_PROTECTED]: 'esse número é protegido e não recebe mensagem a pedido de outras pessoas',
  [WhatsAppRecipientRejectionEnum.RECIPIENT_NOT_ON_WHATSAPP]: 'não achei esse número no WhatsApp',
}

import { isSamePhone } from '../../domain/brazilian-phone.normalizer.js'
import { WhatsAppRecipientRejectionEnum } from '../../domain/enums/whatsapp-recipient-rejection.enum.js'
import { WhatsAppAccessPolicyPort } from '../../domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import { WhatsAppRecipientAuthorizerService } from './whatsapp-recipient-authorizer.service.js'

const REQUESTER_JID = '123456789012345@lid'
const OWNER_PHONE = '5544994170056'
const OTHER_REQUESTER_PHONE = '5511999999999'
const PROTECTED_PHONE = '5544994449621'
const PROTECTED_JID = '5544994449621@s.whatsapp.net'

function buildService(requesterPhone: string) {
  const whatsAppMessenger = {
    sendText: vi.fn(async () => undefined),
    sendDocument: vi.fn(async () => undefined),
    resolveChatJid: vi.fn(async (phone: string) => (phone === PROTECTED_PHONE ? PROTECTED_JID : undefined)),
    resolvePhone: vi.fn(async (): Promise<string | undefined> => requesterPhone),
    resolveConversationJid: vi.fn(async () => undefined),
  } satisfies WhatsAppMessengerPort
  const whatsAppAccessPolicy = {
    isAllowedSender: () => true,
    isOwner: (phone: string) => isSamePhone(OWNER_PHONE, phone),
    isProtectedRecipient: (phone: string) => [OWNER_PHONE, PROTECTED_PHONE].some((protectedPhone) => isSamePhone(protectedPhone, phone)),
    findOwnerPhone: () => undefined,
  } satisfies WhatsAppAccessPolicyPort
  const whatsAppRecipientAuthorizer = new WhatsAppRecipientAuthorizerService(whatsAppMessenger, whatsAppAccessPolicy)
  return { whatsAppRecipientAuthorizer, whatsAppMessenger }
}

describe('WhatsAppRecipientAuthorizerService', () => {
  it('should reject as protected before the generic non owner reason when a non owner asks for a protected phone', async () => {
    const { whatsAppRecipientAuthorizer, whatsAppMessenger } = buildService(OTHER_REQUESTER_PHONE)

    const authorization = await whatsAppRecipientAuthorizer.authorize(REQUESTER_JID, PROTECTED_PHONE)

    expect(authorization).toEqual({ rejectionReason: WhatsAppRecipientRejectionEnum.RECIPIENT_PROTECTED, recipientPhoneSuffix: '9621' })
    expect(whatsAppMessenger.resolveChatJid).not.toHaveBeenCalled()
  })

  it('should reject as not owner when a non owner asks for an unprotected third party', async () => {
    const { whatsAppRecipientAuthorizer } = buildService(OTHER_REQUESTER_PHONE)

    const authorization = await whatsAppRecipientAuthorizer.authorize(REQUESTER_JID, '5511988887777')

    expect(authorization).toEqual({ rejectionReason: WhatsAppRecipientRejectionEnum.REQUESTER_NOT_OWNER, recipientPhoneSuffix: '7777' })
  })

  it('should authorize a protected phone confirmed by whatsapp when the owner asks for it', async () => {
    const { whatsAppRecipientAuthorizer } = buildService(OWNER_PHONE)

    const authorization = await whatsAppRecipientAuthorizer.authorize(REQUESTER_JID, PROTECTED_PHONE)

    expect(authorization).toEqual({ recipientJid: PROTECTED_JID, isRequesterChat: false })
  })

  it('should authorize the requester chat without resolving jids when the recipient is the requester', async () => {
    const { whatsAppRecipientAuthorizer, whatsAppMessenger } = buildService(OWNER_PHONE)

    const authorization = await whatsAppRecipientAuthorizer.authorize(REQUESTER_JID, '554494170056')

    expect(authorization).toEqual({ recipientJid: REQUESTER_JID, isRequesterChat: true })
    expect(whatsAppMessenger.resolveChatJid).not.toHaveBeenCalled()
  })
})

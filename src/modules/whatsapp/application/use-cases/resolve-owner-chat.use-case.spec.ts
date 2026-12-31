import { WhatsAppAccessPolicyPort } from '../../domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import { ResolveOwnerChatUseCase } from './resolve-owner-chat.use-case.js'

function buildMessenger(chatJid?: string): WhatsAppMessengerPort {
  return {
    sendText: vi.fn(),
    sendDocument: vi.fn(),
    resolveChatJid: vi.fn(),
    resolvePhone: vi.fn(),
    resolveConversationJid: vi.fn(async () => chatJid),
  } satisfies WhatsAppMessengerPort
}

function buildPolicy(ownerPhone?: string): WhatsAppAccessPolicyPort {
  return {
    isAllowedSender: () => true,
    isOwner: () => true,
    isProtectedRecipient: () => false,
    findOwnerPhone: () => ownerPhone,
  } satisfies WhatsAppAccessPolicyPort
}

describe('ResolveOwnerChatUseCase', () => {
  it('should return the owner chat id when WhatsApp maps the owner number', async () => {
    const ownerChat = await new ResolveOwnerChatUseCase(buildPolicy('5544999990000'), buildMessenger('123@lid')).execute()

    expect(ownerChat).toEqual({ ownerPhone: '5544999990000', chatJid: '123@lid' })
  })

  it('should fail when the owner is not configured or WhatsApp cannot resolve the chat', async () => {
    await expect(new ResolveOwnerChatUseCase(buildPolicy(), buildMessenger('123@lid')).execute()).rejects.toThrow('WHATSAPP_OWNER_PHONE')
    await expect(new ResolveOwnerChatUseCase(buildPolicy('5544999990000'), buildMessenger()).execute()).rejects.toThrow('owner chat')
  })
})

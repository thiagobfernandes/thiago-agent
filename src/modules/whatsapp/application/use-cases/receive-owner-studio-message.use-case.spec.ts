import { ReceiveOwnerStudioMessageUseCase } from './receive-owner-studio-message.use-case.js'
import type { ReceiveWhatsAppMessageUseCase } from './receive-whatsapp-message.use-case.js'
import type { ResolveOwnerChatUseCase } from './resolve-owner-chat.use-case.js'

describe('ReceiveOwnerStudioMessageUseCase', () => {
  it('should deliver the message as the owner in the owner chat when it comes from the Studio', async () => {
    const resolveOwnerChatUseCase = { execute: vi.fn(async () => ({ ownerPhone: '5544999990000', chatJid: '123@lid' })) }
    const receiveWhatsAppMessageUseCase = { execute: vi.fn(async () => undefined) }
    const receiveOwnerStudioMessageUseCase = new ReceiveOwnerStudioMessageUseCase(
      resolveOwnerChatUseCase as unknown as ResolveOwnerChatUseCase,
      receiveWhatsAppMessageUseCase as unknown as ReceiveWhatsAppMessageUseCase,
    )

    const ownerStudioMessageOutput = await receiveOwnerStudioMessageUseCase.execute({ text: 'aprovo NOUS-012' })

    expect(ownerStudioMessageOutput.messageId).toMatch(/^studio-/)
    expect(receiveWhatsAppMessageUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({ messageId: ownerStudioMessageOutput.messageId, chatJid: '123@lid', senderPhone: '5544999990000', text: 'aprovo NOUS-012' }),
    )
  })

  it('should not throw to the Studio when the delivery fails in the background', async () => {
    const resolveOwnerChatUseCase = { execute: vi.fn(async () => ({ ownerPhone: '5544999990000', chatJid: '123@lid' })) }
    const receiveWhatsAppMessageUseCase = { execute: vi.fn(async () => Promise.reject(new Error('whatsapp down'))) }
    const receiveOwnerStudioMessageUseCase = new ReceiveOwnerStudioMessageUseCase(
      resolveOwnerChatUseCase as unknown as ResolveOwnerChatUseCase,
      receiveWhatsAppMessageUseCase as unknown as ReceiveWhatsAppMessageUseCase,
    )

    await expect(receiveOwnerStudioMessageUseCase.execute({ text: 'oi' })).resolves.toEqual({ messageId: expect.stringMatching(/^studio-/) })
  })
})

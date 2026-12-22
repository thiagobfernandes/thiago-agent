import { ConversationActionEnum } from '../../../agents/index.js'
import { ConversationChannelEnum, ConversationReplyDTO } from '../../../conversations/index.js'
import type { ConfirmReplySentUseCase, HandleConversationMessageUseCase } from '../../../conversations/index.js'
import type { ApplicationRestartOutputDTO, RestartApplicationUseCase } from '../../../system/index.js'
import { WhatsAppAccessPolicyPort } from '../../domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import { ReceiveWhatsAppMessageUseCase } from './receive-whatsapp-message.use-case.js'

const CHAT_JID = '5511999999999@s.whatsapp.net'
const incomingMessage = { messageId: 'm1', chatJid: CHAT_JID, senderPhone: '5511999999999', text: 'reinicia aí' }

function buildConversationReply(action: ConversationActionEnum, reply: string): ConversationReplyDTO {
  return Object.assign(new ConversationReplyDTO(), { conversationId: 'c1', action, reply })
}

function buildUseCase(
  conversationReplyDTO: ConversationReplyDTO,
  restartOutput: () => Promise<ApplicationRestartOutputDTO>,
  isAllowedSender = true,
  isOwner = false,
) {
  const callOrder: string[] = []
  const whatsAppMessenger = {
    sendText: vi.fn(async (_chatJid: string, text: string) => {
      callOrder.push(`send:${text}`)
    }),
    sendDocument: vi.fn(async () => undefined),
    resolveChatJid: vi.fn(async () => undefined),
    resolvePhone: vi.fn(async () => undefined),
  } satisfies WhatsAppMessengerPort
  const whatsAppAccessPolicy = {
    isAllowedSender: () => isAllowedSender,
    isOwner: () => isOwner,
    isProtectedRecipient: () => false,
  } satisfies WhatsAppAccessPolicyPort
  const handleConversationMessageUseCase = { execute: vi.fn(async () => conversationReplyDTO) }
  const restartApplicationUseCase = {
    execute: vi.fn(async () => {
      callOrder.push('restart')
      return restartOutput()
    }),
  }
  const confirmReplySentUseCase = {
    execute: vi.fn(async () => {
      callOrder.push('confirm')
    }),
  }
  const receiveWhatsAppMessageUseCase = new ReceiveWhatsAppMessageUseCase(
    whatsAppAccessPolicy,
    whatsAppMessenger,
    handleConversationMessageUseCase as unknown as HandleConversationMessageUseCase,
    restartApplicationUseCase as unknown as RestartApplicationUseCase,
    confirmReplySentUseCase as unknown as ConfirmReplySentUseCase,
  )
  return { receiveWhatsAppMessageUseCase, whatsAppMessenger, handleConversationMessageUseCase, restartApplicationUseCase, confirmReplySentUseCase, callOrder }
}

describe('ReceiveWhatsAppMessageUseCase', () => {
  it('should send nothing when the same event was already answered', async () => {
    const duplicateReply = Object.assign(buildConversationReply(ConversationActionEnum.REPLY, ''), { duplicate: true })
    const { receiveWhatsAppMessageUseCase, whatsAppMessenger, restartApplicationUseCase } = buildUseCase(duplicateReply, async () => ({
      restartScheduled: true,
    }))

    await receiveWhatsAppMessageUseCase.execute(incomingMessage)

    expect(whatsAppMessenger.sendText).not.toHaveBeenCalled()
    expect(restartApplicationUseCase.execute).not.toHaveBeenCalled()
  })

  it('should confirm the delivery of the reply right after sending it', async () => {
    const reply = Object.assign(buildConversationReply(ConversationActionEnum.REPLY, 'Oi'), { eventId: 'm1' })
    const { receiveWhatsAppMessageUseCase, confirmReplySentUseCase, callOrder } = buildUseCase(reply, async () => ({ restartScheduled: true }))

    await receiveWhatsAppMessageUseCase.execute(incomingMessage)

    expect(callOrder).toEqual(['send:Oi', 'confirm'])
    expect(confirmReplySentUseCase.execute).toHaveBeenCalledWith({ channel: ConversationChannelEnum.WHATSAPP, requesterId: CHAT_JID, eventId: 'm1' })
  })

  it.each([
    [CHAT_JID, true, true],
    ['123@lid', true, true],
    ['123@g.us', true, false],
    [CHAT_JID, false, false],
  ] as const)('forwards the owner message ID only for direct owner chats (%s, owner=%s)', async (chatJid, owner, authorized) => {
    const { receiveWhatsAppMessageUseCase, handleConversationMessageUseCase } = buildUseCase(
      buildConversationReply(ConversationActionEnum.REPLY, 'OK'),
      async () => ({ restartScheduled: false }),
      true,
      owner,
    )
    await receiveWhatsAppMessageUseCase.execute({ ...incomingMessage, chatJid, text: 'aprovo CTX-001' })
    expect(handleConversationMessageUseCase.execute).toHaveBeenCalledExactlyOnceWith({
      channel: ConversationChannelEnum.WHATSAPP,
      requesterId: chatJid,
      text: 'aprovo CTX-001',
      eventId: incomingMessage.messageId,
      ...(authorized ? { ownerMessageId: incomingMessage.messageId } : {}),
    })
  })

  it('should send the reply first and then restart when the action is restart', async () => {
    const { receiveWhatsAppMessageUseCase, handleConversationMessageUseCase, callOrder } = buildUseCase(
      buildConversationReply(ConversationActionEnum.RESTART, 'Bora, vou compilar e reiniciar!'),
      async () => ({ restartScheduled: true }),
    )

    await receiveWhatsAppMessageUseCase.execute(incomingMessage)

    expect(handleConversationMessageUseCase.execute).toHaveBeenCalledWith({
      channel: ConversationChannelEnum.WHATSAPP,
      requesterId: CHAT_JID,
      text: 'reinicia aí',
      eventId: 'm1',
    })
    expect(callOrder).toEqual(['send:Bora, vou compilar e reiniciar!', 'restart'])
  })

  it('should send the end of the error to the same chat when the restart fails', async () => {
    const { receiveWhatsAppMessageUseCase, whatsAppMessenger } = buildUseCase(
      buildConversationReply(ConversationActionEnum.RESTART, 'Bora, vou compilar e reiniciar!'),
      async () => ({ restartScheduled: false, failureReason: 'error TS2322: tipo errado' }),
    )

    await receiveWhatsAppMessageUseCase.execute(incomingMessage)

    expect(whatsAppMessenger.sendText).toHaveBeenCalledTimes(2)
    expect(whatsAppMessenger.sendText).toHaveBeenLastCalledWith(CHAT_JID, expect.stringContaining('Não rolou reiniciar'))
    expect(whatsAppMessenger.sendText).toHaveBeenLastCalledWith(CHAT_JID, expect.stringContaining('error TS2322: tipo errado'))
  })

  it('should warn the requester without throwing when the restart throws unexpectedly', async () => {
    const { receiveWhatsAppMessageUseCase, whatsAppMessenger } = buildUseCase(
      buildConversationReply(ConversationActionEnum.RESTART, 'Bora, vou compilar e reiniciar!'),
      async () => {
        throw new Error('spawn EACCES')
      },
    )

    await expect(receiveWhatsAppMessageUseCase.execute(incomingMessage)).resolves.toBeDefined()
    expect(whatsAppMessenger.sendText).toHaveBeenLastCalledWith(CHAT_JID, expect.stringContaining('Não rolou reiniciar'))
  })

  it.each([ConversationActionEnum.REPLY, ConversationActionEnum.PROPOSE_PLAN, ConversationActionEnum.DISCARD_PLAN, ConversationActionEnum.EXECUTE])(
    'should not restart when the action is %s',
    async (conversationAction) => {
      const { receiveWhatsAppMessageUseCase, whatsAppMessenger, restartApplicationUseCase } = buildUseCase(
        buildConversationReply(conversationAction, 'Opa!'),
        async () => ({ restartScheduled: true }),
      )

      await receiveWhatsAppMessageUseCase.execute(incomingMessage)

      expect(restartApplicationUseCase.execute).not.toHaveBeenCalled()
      expect(whatsAppMessenger.sendText).toHaveBeenCalledExactlyOnceWith(CHAT_JID, 'Opa!')
    },
  )

  it.each([
    { scenario: 'is not in the allowlist', senderPhone: '5511888888888', isAllowedSender: false },
    { scenario: 'has no resolved phone', senderPhone: undefined, isAllowedSender: true },
  ])('should ignore the message without replying or restarting when the sender $scenario', async ({ senderPhone, isAllowedSender }) => {
    const { receiveWhatsAppMessageUseCase, whatsAppMessenger, handleConversationMessageUseCase, restartApplicationUseCase } = buildUseCase(
      buildConversationReply(ConversationActionEnum.RESTART, 'Bora!'),
      async () => ({ restartScheduled: true }),
      isAllowedSender,
    )

    const conversationReplyDTO = await receiveWhatsAppMessageUseCase.execute({ ...incomingMessage, senderPhone })

    expect(conversationReplyDTO).toBeUndefined()
    expect(handleConversationMessageUseCase.execute).not.toHaveBeenCalled()
    expect(whatsAppMessenger.sendText).not.toHaveBeenCalled()
    expect(restartApplicationUseCase.execute).not.toHaveBeenCalled()
  })
})

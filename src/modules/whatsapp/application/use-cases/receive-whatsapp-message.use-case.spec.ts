import { Logger } from '@nestjs/common'
import { ConversationActionEnum } from '../../../agents/index.js'
import { ConversationChannelEnum, ConversationReplyDTO } from '../../../conversations/index.js'
import type { ConfirmReplySentUseCase, HandleConversationMessageUseCase } from '../../../conversations/index.js'
import type { DevSessionMessageType, DevSessionService } from '../../../dev-sessions/index.js'
import { DOCUMENT_MAX_BYTES, DocumentExtractionException, DocumentExtractionFailureEnum } from '../../../documents/index.js'
import type { ExtractDocumentTextUseCase } from '../../../documents/index.js'
import type { ApplicationRestartOutputDTO, RestartApplicationUseCase } from '../../../system/index.js'
import { AudioTranscriptionException, AudioTranscriptionFailureEnum } from '../../../transcription/index.js'
import type { AudioTranscriptionOutputDTO, TranscribeAudioDTO, TranscribeAudioUseCase } from '../../../transcription/index.js'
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
  transcribe: (transcribeAudioDTO: TranscribeAudioDTO) => Promise<AudioTranscriptionOutputDTO> = async () => ({ text: 'texto falado' }),
) {
  const callOrder: string[] = []
  const whatsAppMessenger = {
    sendText: vi.fn(async (_chatJid: string, text: string) => {
      callOrder.push(`send:${text}`)
    }),
    sendDocument: vi.fn(async () => undefined),
    resolveChatJid: vi.fn(async () => undefined),
    resolvePhone: vi.fn(async () => undefined),
    resolveConversationJid: vi.fn(async () => undefined),
  } satisfies WhatsAppMessengerPort
  const whatsAppAccessPolicy = {
    isAllowedSender: () => isAllowedSender,
    isOwner: () => isOwner,
    isProtectedRecipient: () => false,
    findOwnerPhone: () => undefined,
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
  const transcribeAudioUseCase = { execute: vi.fn(transcribe) }
  const extractDocumentTextUseCase = { execute: vi.fn(async ({ fileName }: { fileName: string }) => ({ fileName, text: 'Semana 1: álgebra' })) }
  const devSessionService = { handle: vi.fn(async (_devSessionMessage: DevSessionMessageType) => false) }
  const receiveWhatsAppMessageUseCase = new ReceiveWhatsAppMessageUseCase(
    whatsAppAccessPolicy,
    whatsAppMessenger,
    handleConversationMessageUseCase as unknown as HandleConversationMessageUseCase,
    restartApplicationUseCase as unknown as RestartApplicationUseCase,
    confirmReplySentUseCase as unknown as ConfirmReplySentUseCase,
    transcribeAudioUseCase as unknown as TranscribeAudioUseCase,
    extractDocumentTextUseCase as unknown as ExtractDocumentTextUseCase,
    devSessionService as unknown as DevSessionService,
  )
  return {
    receiveWhatsAppMessageUseCase,
    whatsAppMessenger,
    handleConversationMessageUseCase,
    restartApplicationUseCase,
    confirmReplySentUseCase,
    transcribeAudioUseCase,
    extractDocumentTextUseCase,
    devSessionService,
    callOrder,
  }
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

  it('should keep the message away from James when the dev session handles it', async () => {
    const { receiveWhatsAppMessageUseCase, devSessionService, handleConversationMessageUseCase, callOrder } = buildUseCase(
      buildConversationReply(ConversationActionEnum.REPLY, 'OK'),
      async () => ({ restartScheduled: true }),
      true,
      true,
    )
    devSessionService.handle.mockImplementationOnce(async ({ reply }) => {
      await reply('**Pronto**')
      return true
    })

    await receiveWhatsAppMessageUseCase.execute(incomingMessage)

    expect(devSessionService.handle).toHaveBeenCalledWith(expect.objectContaining({ messageId: 'm1', ownerId: CHAT_JID, text: 'reinicia aí' }))
    expect(callOrder).toEqual(['send:*Pronto*'])
    expect(handleConversationMessageUseCase.execute).not.toHaveBeenCalled()
  })

  it('should never offer the dev session to a group or to someone who is not the owner', async () => {
    const reply = buildConversationReply(ConversationActionEnum.REPLY, 'OK')
    const owner = buildUseCase(reply, async () => ({ restartScheduled: true }), true, true)
    const guest = buildUseCase(reply, async () => ({ restartScheduled: true }), true, false)

    await owner.receiveWhatsAppMessageUseCase.execute({ ...incomingMessage, chatJid: '123@g.us' })
    await guest.receiveWhatsAppMessageUseCase.execute(incomingMessage)

    expect(owner.devSessionService.handle).not.toHaveBeenCalled()
    expect(guest.devSessionService.handle).not.toHaveBeenCalled()
  })

  it('should send one processing notice when the reply takes long and none when it is fast', async () => {
    vi.useFakeTimers()
    try {
      const reply = buildConversationReply(ConversationActionEnum.REPLY, 'Pronto')
      const { receiveWhatsAppMessageUseCase, handleConversationMessageUseCase, callOrder } = buildUseCase(reply, async () => ({ restartScheduled: true }))

      await receiveWhatsAppMessageUseCase.execute(incomingMessage)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(callOrder).toEqual(['send:Pronto'])

      handleConversationMessageUseCase.execute.mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve(reply), 180_000)))
      const slowExecution = receiveWhatsAppMessageUseCase.execute(incomingMessage)
      await vi.advanceTimersByTimeAsync(180_000)
      await slowExecution

      expect(callOrder).toEqual(['send:Pronto', expect.stringContaining('send:Recebi!'), 'send:Pronto'])
    } finally {
      vi.useRealTimers()
    }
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

describe('ReceiveWhatsAppMessageUseCase with audio', () => {
  const TRANSCRIPT = 'me lembra de ligar pro banco'
  const AUDIO = Buffer.from('ogg-opus')
  const SENT_AT = new Date('2026-12-22T12:00:00Z')

  function buildAudioMessage(download: () => Promise<Buffer> = async () => AUDIO) {
    const { text: _text, ...messageWithoutText } = incomingMessage
    return { ...messageWithoutText, sentAt: SENT_AT, audio: { mimetype: 'audio/ogg; codecs=opus', declaredBytes: AUDIO.length, download: vi.fn(download) } }
  }

  let warnSpy: ReturnType<typeof vi.spyOn>
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
    errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should send the transcript to the conversation with the same event and owner rules when the audio is transcribed', async () => {
    // Arrange
    const { receiveWhatsAppMessageUseCase, handleConversationMessageUseCase, transcribeAudioUseCase, whatsAppMessenger } = buildUseCase(
      buildConversationReply(ConversationActionEnum.REPLY, 'Anotado!'),
      async () => ({ restartScheduled: false }),
      true,
      true,
      async () => ({ text: TRANSCRIPT }),
    )

    // Act
    await receiveWhatsAppMessageUseCase.execute(buildAudioMessage())

    // Assert
    expect(transcribeAudioUseCase.execute).toHaveBeenCalledExactlyOnceWith({ audio: AUDIO, mimetype: 'audio/ogg; codecs=opus' })
    expect(handleConversationMessageUseCase.execute).toHaveBeenCalledExactlyOnceWith({
      channel: ConversationChannelEnum.WHATSAPP,
      requesterId: CHAT_JID,
      text: TRANSCRIPT,
      eventId: 'm1',
      sentAt: SENT_AT,
      ownerMessageId: 'm1',
    })
    expect(whatsAppMessenger.sendText).toHaveBeenCalledExactlyOnceWith(CHAT_JID, 'Anotado!')
  })

  it.each([
    ['the audio is invalid', async () => Promise.reject(new AudioTranscriptionException(AudioTranscriptionFailureEnum.INVALID_AUDIO))],
    ['the transcriber is unavailable', async () => Promise.reject(new AudioTranscriptionException(AudioTranscriptionFailureEnum.UNAVAILABLE))],
  ])('should warn the chat that the audio could not be transcribed without calling the conversation when %s', async (_scenario, transcribe) => {
    const { receiveWhatsAppMessageUseCase, handleConversationMessageUseCase, whatsAppMessenger } = buildUseCase(
      buildConversationReply(ConversationActionEnum.REPLY, 'Anotado!'),
      async () => ({ restartScheduled: false }),
      true,
      true,
      transcribe,
    )

    const conversationReplyDTO = await receiveWhatsAppMessageUseCase.execute(buildAudioMessage())

    expect(conversationReplyDTO).toBeUndefined()
    expect(handleConversationMessageUseCase.execute).not.toHaveBeenCalled()
    expect(whatsAppMessenger.sendText).toHaveBeenCalledExactlyOnceWith(
      CHAT_JID,
      'Não consegui transcrever seu áudio. Pode mandar de novo ou escrever em texto?',
    )
  })

  it('should warn the chat without transcribing when the audio download fails', async () => {
    const { receiveWhatsAppMessageUseCase, handleConversationMessageUseCase, transcribeAudioUseCase, whatsAppMessenger } = buildUseCase(
      buildConversationReply(ConversationActionEnum.REPLY, 'Anotado!'),
      async () => ({ restartScheduled: false }),
    )

    await receiveWhatsAppMessageUseCase.execute(buildAudioMessage(async () => Promise.reject(new Error('media expired'))))

    expect(transcribeAudioUseCase.execute).not.toHaveBeenCalled()
    expect(handleConversationMessageUseCase.execute).not.toHaveBeenCalled()
    expect(whatsAppMessenger.sendText).toHaveBeenCalledExactlyOnceWith(CHAT_JID, expect.stringContaining('Não consegui transcrever seu áudio'))
  })

  it('should warn the chat without transcribing when the audio download times out', async () => {
    const { receiveWhatsAppMessageUseCase, handleConversationMessageUseCase, transcribeAudioUseCase, whatsAppMessenger } = buildUseCase(
      buildConversationReply(ConversationActionEnum.REPLY, 'Anotado!'),
      async () => ({ restartScheduled: false }),
    )

    await receiveWhatsAppMessageUseCase.execute(buildAudioMessage(async () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'))))

    expect(transcribeAudioUseCase.execute).not.toHaveBeenCalled()
    expect(handleConversationMessageUseCase.execute).not.toHaveBeenCalled()
    expect(whatsAppMessenger.sendText).toHaveBeenCalledExactlyOnceWith(
      CHAT_JID,
      'Não consegui transcrever seu áudio. Pode mandar de novo ou escrever em texto?',
    )
  })

  it('should not log the transcript when the audio is transcribed', async () => {
    const logSpy = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
    const { receiveWhatsAppMessageUseCase } = buildUseCase(
      buildConversationReply(ConversationActionEnum.REPLY, 'Anotado!'),
      async () => ({ restartScheduled: false }),
      true,
      false,
      async () => ({ text: TRANSCRIPT }),
    )

    await receiveWhatsAppMessageUseCase.execute(buildAudioMessage())

    const loggedArguments = [logSpy, warnSpy, errorSpy].flatMap((spy) => spy.mock.calls.flat())
    expect(JSON.stringify(loggedArguments)).not.toContain(TRANSCRIPT)
  })

  it('should neither download nor transcribe the audio when the sender is not in the allowlist', async () => {
    const { receiveWhatsAppMessageUseCase, transcribeAudioUseCase, whatsAppMessenger } = buildUseCase(
      buildConversationReply(ConversationActionEnum.REPLY, 'Anotado!'),
      async () => ({ restartScheduled: false }),
      false,
    )
    const audioMessage = buildAudioMessage()

    await receiveWhatsAppMessageUseCase.execute(audioMessage)

    expect(audioMessage.audio.download).not.toHaveBeenCalled()
    expect(transcribeAudioUseCase.execute).not.toHaveBeenCalled()
    expect(whatsAppMessenger.sendText).not.toHaveBeenCalled()
  })
})

describe('ReceiveWhatsAppMessageUseCase with a document', () => {
  const buildDocumentUseCase = (isAllowedSender = true) =>
    buildUseCase(buildConversationReply(ConversationActionEnum.REPLY, 'li'), async () => ({ restartScheduled: true }), isAllowedSender)
  const buildDocumentMessage = (text?: string, declaredBytes = 10) => ({
    ...incomingMessage,
    text,
    document: { fileName: 'plano.pdf', declaredBytes, download: vi.fn(async () => Buffer.from('pdf')) },
  })

  it.each([
    ['the caption', 'passa pro Learning Path Architect', 'passa pro Learning Path Architect'],
    ['a fixed text when there is no caption', undefined, 'Te mandei o documento plano.pdf.'],
  ])('should hand the extracted document over with %s', async (_scenario, caption, text) => {
    const { receiveWhatsAppMessageUseCase, handleConversationMessageUseCase } = buildDocumentUseCase()

    await receiveWhatsAppMessageUseCase.execute(buildDocumentMessage(caption))

    expect(handleConversationMessageUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({ text, document: { fileName: 'plano.pdf', text: 'Semana 1: álgebra' } }),
    )
  })

  it('should not download the document of a sender outside the allowlist', async () => {
    const { receiveWhatsAppMessageUseCase } = buildDocumentUseCase(false)
    const message = buildDocumentMessage()

    await receiveWhatsAppMessageUseCase.execute(message)

    expect(message.document.download).not.toHaveBeenCalled()
  })

  it('should refuse a document declared above the limit without downloading it', async () => {
    const { receiveWhatsAppMessageUseCase, handleConversationMessageUseCase, whatsAppMessenger } = buildDocumentUseCase()
    const message = buildDocumentMessage('segue', DOCUMENT_MAX_BYTES + 1)

    await receiveWhatsAppMessageUseCase.execute(message)

    expect(message.document.download).not.toHaveBeenCalled()
    expect(handleConversationMessageUseCase.execute).not.toHaveBeenCalled()
    expect(whatsAppMessenger.sendText).toHaveBeenCalledWith(CHAT_JID, expect.stringContaining('10 MB'))
  })

  it.each([
    [new DocumentExtractionException(DocumentExtractionFailureEnum.NO_TEXT), 'só imagem'],
    [new Error('socket'), 'baixar'],
  ])('should tell the sender why the document was not read and not call James', async (error, expected) => {
    const { receiveWhatsAppMessageUseCase, handleConversationMessageUseCase, extractDocumentTextUseCase, whatsAppMessenger } = buildDocumentUseCase()
    extractDocumentTextUseCase.execute.mockRejectedValue(error)

    await receiveWhatsAppMessageUseCase.execute(buildDocumentMessage('segue'))

    expect(handleConversationMessageUseCase.execute).not.toHaveBeenCalled()
    expect(whatsAppMessenger.sendText).toHaveBeenCalledWith(CHAT_JID, expect.stringContaining(expected))
  })
})

import { Logger } from '@nestjs/common'
import { downloadMediaMessage } from '@whiskeysockets/baileys'
import type { BaileysEventMap, WAMessage } from '@whiskeysockets/baileys'
import type { WhatsAppIncomingMessageType } from '../../domain/types/whatsapp-incoming-message.type.js'
import { WhatsAppBaileysMessengerAdapter } from './whatsapp-baileys.messenger.adapter.js'

vi.mock('@whiskeysockets/baileys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@whiskeysockets/baileys')>()),
  downloadMediaMessage: vi.fn(),
}))

const PHONE = '5511999999999'
const PHONE_JID = `${PHONE}@s.whatsapp.net`
const LID = '123456789012345@lid'

function buildAdapter(phoneJidForLid?: string) {
  vi.stubEnv('WHATSAPP_ALLOWED_PHONES', PHONE)
  const whatsAppBaileysMessengerAdapter = new WhatsAppBaileysMessengerAdapter()
  Reflect.set(whatsAppBaileysMessengerAdapter, 'socket', { signalRepository: { lidMapping: { getPNForLID: async () => phoneJidForLid } } })
  const contactSeenHandler = vi.fn(async () => undefined)
  const incomingMessageHandler = vi.fn(async () => undefined)
  whatsAppBaileysMessengerAdapter.onContactSeen(contactSeenHandler)
  whatsAppBaileysMessengerAdapter.onIncomingMessage(incomingMessageHandler)
  const receive = async (waMessage: Partial<WAMessage>) => {
    const messagesUpsert = { type: 'notify', messages: [waMessage] } as BaileysEventMap['messages.upsert']
    await (Reflect.get(whatsAppBaileysMessengerAdapter, 'handleMessagesUpsert') as (upsert: typeof messagesUpsert) => Promise<void>).call(
      whatsAppBaileysMessengerAdapter,
      messagesUpsert,
    )
  }
  return { contactSeenHandler, incomingMessageHandler, receive }
}

describe('WhatsAppBaileysMessengerAdapter.onContactSeen', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('should report the phone and name and still deliver the text', async () => {
    const { contactSeenHandler, incomingMessageHandler, receive } = buildAdapter()

    await receive({ key: { id: 'm1', remoteJid: PHONE_JID }, pushName: 'Ana', message: { conversation: 'oi' } })

    expect(contactSeenHandler).toHaveBeenCalledExactlyOnceWith({ phone: PHONE, name: 'Ana' })
    expect(incomingMessageHandler).toHaveBeenCalledExactlyOnceWith({ messageId: 'm1', chatJid: PHONE_JID, senderPhone: PHONE, text: 'oi' })
  })

  it('should report the contact without delivering when the message has neither text nor audio', async () => {
    const { contactSeenHandler, incomingMessageHandler, receive } = buildAdapter()

    await receive({ key: { id: 'm1', remoteJid: PHONE_JID }, message: { imageMessage: { mimetype: 'image/jpeg' } } })

    expect(contactSeenHandler).toHaveBeenCalledExactlyOnceWith({ phone: PHONE, name: undefined })
    expect(incomingMessageHandler).not.toHaveBeenCalled()
  })

  it('should deliver a lazy audio without downloading it when the message is a voice note', async () => {
    const { contactSeenHandler, incomingMessageHandler, receive } = buildAdapter()

    await receive({ key: { id: 'm1', remoteJid: PHONE_JID }, message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, fileLength: 2048 } } })

    expect(contactSeenHandler).toHaveBeenCalledOnce()
    expect(incomingMessageHandler).toHaveBeenCalledExactlyOnceWith({
      messageId: 'm1',
      chatJid: PHONE_JID,
      senderPhone: PHONE,
      audio: { mimetype: 'audio/ogg; codecs=opus', declaredBytes: 2048, download: expect.any(Function) },
    })
  })

  it('should use the real phone when the chat is a LID', async () => {
    const { contactSeenHandler, receive } = buildAdapter(PHONE_JID)

    await receive({ key: { id: 'm1', remoteJid: LID }, message: { conversation: 'oi' } })

    expect(contactSeenHandler).toHaveBeenCalledExactlyOnceWith({ phone: PHONE, name: undefined })
  })

  it('should deliver the text without a contact when the LID has no known phone', async () => {
    const { contactSeenHandler, incomingMessageHandler, receive } = buildAdapter()

    await receive({ key: { id: 'm1', remoteJid: LID }, message: { conversation: 'oi' } })

    expect(contactSeenHandler).not.toHaveBeenCalled()
    expect(incomingMessageHandler).toHaveBeenCalledOnce()
  })

  it.each([
    ['a group', { id: 'm1', remoteJid: '123@g.us' }],
    ['the own account', { id: 'm1', remoteJid: PHONE_JID, fromMe: true }],
  ])('should ignore messages from %s', async (_source, key) => {
    const { contactSeenHandler, receive } = buildAdapter()

    await receive({ key, message: { conversation: 'oi' } })

    expect(contactSeenHandler).not.toHaveBeenCalled()
  })

  it('should still deliver the text when saving the contact fails', async () => {
    const { contactSeenHandler, incomingMessageHandler, receive } = buildAdapter()
    contactSeenHandler.mockRejectedValueOnce(new Error('database down'))

    await receive({ key: { id: 'm1', remoteJid: PHONE_JID }, message: { conversation: 'oi' } })

    expect(incomingMessageHandler).toHaveBeenCalledOnce()
  })
})

describe('WhatsAppBaileysMessengerAdapter audio download', () => {
  const VOICE_NOTE = { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, fileLength: 2048 } }

  async function receiveVoiceNote(message: WAMessage['message'] = VOICE_NOTE): Promise<WhatsAppIncomingMessageType> {
    const { incomingMessageHandler, receive } = buildAdapter()
    await receive({ key: { id: 'm1', remoteJid: PHONE_JID }, message })
    return (incomingMessageHandler.mock.calls[0] as unknown as [WhatsAppIncomingMessageType])[0]
  }

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    vi.mocked(downloadMediaMessage).mockReset()
  })

  it('should download the audio into memory with an abort signal when the download is requested', async () => {
    const audio = Buffer.from('opus')
    vi.mocked(downloadMediaMessage).mockResolvedValue(audio)
    const whatsAppIncomingMessage = await receiveVoiceNote()

    const downloaded = await whatsAppIncomingMessage.audio?.download()

    expect(downloaded).toBe(audio)
    expect(downloadMediaMessage).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'buffer', { options: { signal: expect.any(AbortSignal) } })
  })

  it('should reject the download when the media server does not answer within the timeout', async () => {
    vi.stubEnv('WHATSAPP_AUDIO_DOWNLOAD_TIMEOUT_MS', '20')
    vi.mocked(downloadMediaMessage).mockImplementation(
      async (_waMessage, _type, mediaDownloadOptions) =>
        new Promise((_resolve, reject) => {
          mediaDownloadOptions.options?.signal?.addEventListener('abort', () => reject(mediaDownloadOptions.options?.signal?.reason))
        }),
    )
    const whatsAppIncomingMessage = await receiveVoiceNote()

    await expect(whatsAppIncomingMessage.audio?.download()).rejects.toMatchObject({ name: 'TimeoutError' })
  })

  it('should reject without downloading when the declared size is above the limit', async () => {
    vi.stubEnv('WHATSAPP_AUDIO_MAX_BYTES', '1024')
    const whatsAppIncomingMessage = await receiveVoiceNote()

    await expect(whatsAppIncomingMessage.audio?.download()).rejects.toThrow()
    expect(downloadMediaMessage).not.toHaveBeenCalled()
  })
})

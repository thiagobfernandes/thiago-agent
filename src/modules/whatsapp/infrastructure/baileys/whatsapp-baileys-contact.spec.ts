import { Logger } from '@nestjs/common'
import type { BaileysEventMap, WAMessage } from '@whiskeysockets/baileys'
import { WhatsAppBaileysMessengerAdapter } from './whatsapp-baileys.messenger.adapter.js'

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

  it('should report the contact when the message has no text', async () => {
    const { contactSeenHandler, incomingMessageHandler, receive } = buildAdapter()

    await receive({ key: { id: 'm1', remoteJid: PHONE_JID }, message: { audioMessage: {} } })

    expect(contactSeenHandler).toHaveBeenCalledExactlyOnceWith({ phone: PHONE, name: undefined })
    expect(incomingMessageHandler).not.toHaveBeenCalled()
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

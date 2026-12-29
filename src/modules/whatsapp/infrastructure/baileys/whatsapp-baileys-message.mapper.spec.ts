import type { WAMessage } from '@whiskeysockets/baileys'
import { WhatsAppBaileysMessageMapper } from './whatsapp-baileys-message.mapper.js'

function buildMessage(message: WAMessage['message']): WAMessage {
  return { key: { id: 'm1', remoteJid: '5511999999999@s.whatsapp.net' }, message } as WAMessage
}

describe('WhatsAppBaileysMessageMapper.extractAudio', () => {
  it('should return the mimetype and declared size when the message is a voice note', () => {
    const waMessage = buildMessage({ audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, fileLength: 4096 } })

    const whatsAppAudio = WhatsAppBaileysMessageMapper.extractAudio(waMessage)

    expect(whatsAppAudio).toEqual({ mimetype: 'audio/ogg; codecs=opus', declaredBytes: 4096 })
  })

  it('should return the audio without a declared size when a forwarded audio file has no length', () => {
    const waMessage = buildMessage({ audioMessage: { mimetype: 'audio/mpeg' } })

    const whatsAppAudio = WhatsAppBaileysMessageMapper.extractAudio(waMessage)

    expect(whatsAppAudio).toEqual({ mimetype: 'audio/mpeg', declaredBytes: undefined })
  })

  it('should return the audio when it is wrapped in a disappearing message', () => {
    const waMessage = buildMessage({ ephemeralMessage: { message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, fileLength: 10 } } } })

    const whatsAppAudio = WhatsAppBaileysMessageMapper.extractAudio(waMessage)

    expect(whatsAppAudio).toEqual({ mimetype: 'audio/ogg; codecs=opus', declaredBytes: 10 })
  })

  it.each([
    ['a text message', { conversation: 'oi' }],
    ['an image', { imageMessage: { mimetype: 'image/jpeg' } }],
    ['an empty message', undefined],
  ])('should return undefined when the message is %s', (_scenario, message) => {
    const whatsAppAudio = WhatsAppBaileysMessageMapper.extractAudio(buildMessage(message))

    expect(whatsAppAudio).toBeUndefined()
  })
})

describe('WhatsAppBaileysMessageMapper.extractDocument', () => {
  const documentMessage = { fileName: 'plano.pdf', caption: ' monta ', fileLength: 2048 }
  const expected = { fileName: 'plano.pdf', caption: 'monta', declaredBytes: 2048 }

  it.each([
    ['sent alone', { documentMessage }],
    ['sent with a caption', { documentWithCaptionMessage: { message: { documentMessage } } }],
    ['in a disappearing chat', { ephemeralMessage: { message: { documentWithCaptionMessage: { message: { documentMessage } } } } }],
  ])('should return the document when it is %s', (_scenario, message) => {
    expect(WhatsAppBaileysMessageMapper.extractDocument(buildMessage(message))).toEqual(expected)
  })

  it('should return undefined when the message is a text', () => {
    expect(WhatsAppBaileysMessageMapper.extractDocument(buildMessage({ conversation: 'oi' }))).toBeUndefined()
  })
})

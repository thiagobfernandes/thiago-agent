import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { WhatsAppBaileysMessengerAdapter } from './whatsapp-baileys.messenger.adapter.js'

const CHAT_JID = '5511999999999@s.whatsapp.net'
const PDF_CONTENT = '%PDF-1.4'
const STARTUP_PHONE = '5544994170056'
const RECIPIENT_JID = '5544994449621@s.whatsapp.net'
const REQUESTER_LID = '123456789012345@lid'

type TemporaryDirsType = { rootDir: string; allowedDir: string; otherAllowedDir: string; outsideDir: string }

async function createTemporaryDirs(): Promise<TemporaryDirsType> {
  const rootDir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'whatsapp-document-')))
  const temporaryDirs = {
    rootDir,
    allowedDir: path.join(rootDir, 'allowed'),
    otherAllowedDir: path.join(rootDir, 'other-allowed'),
    outsideDir: path.join(rootDir, 'outside'),
  }
  await Promise.all([temporaryDirs.allowedDir, temporaryDirs.otherAllowedDir, temporaryDirs.outsideDir].map((dir) => mkdir(dir)))
  return temporaryDirs
}

async function createFile(dir: string, fileName: string): Promise<string> {
  const filePath = path.join(dir, fileName)
  await writeFile(filePath, PDF_CONTENT)
  return filePath
}

function buildAdapter(allowedDirs: string) {
  vi.stubEnv('WHATSAPP_ALLOWED_PHONES', '5511999999999')
  vi.stubEnv('WHATSAPP_DOCUMENT_ALLOWED_DIRS', allowedDirs)
  const whatsAppBaileysMessengerAdapter = new WhatsAppBaileysMessengerAdapter()
  const fakeSocket = { getStatus: () => 'open', sendMessage: vi.fn(async () => undefined) }
  Reflect.set(whatsAppBaileysMessengerAdapter, 'socket', fakeSocket)
  return { whatsAppBaileysMessengerAdapter, fakeSocket }
}

function expectRejectionText(fakeSocket: ReturnType<typeof buildAdapter>['fakeSocket'], fileName: string, reasonText: string): void {
  expect(fakeSocket.sendMessage).toHaveBeenCalledTimes(1)
  expect(fakeSocket.sendMessage).toHaveBeenCalledWith(CHAT_JID, { text: `Não consegui te mandar o arquivo "${fileName}": ${reasonText}.` })
}

describe('WhatsAppBaileysMessengerAdapter.sendDocument', () => {
  let temporaryDirs: TemporaryDirsType

  beforeEach(async () => {
    temporaryDirs = await createTemporaryDirs()
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(temporaryDirs.rootDir, { recursive: true, force: true })
  })

  it('should send the pdf with its real path, mimetype, file name and caption when the file is inside an allowed dir', async () => {
    const filePath = await createFile(temporaryDirs.allowedDir, 'guia.pdf')
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, filePath, 'Guia.pdf', 'Seu guia')

    expect(fakeSocket.sendMessage).toHaveBeenCalledWith(CHAT_JID, {
      document: { url: filePath },
      mimetype: 'application/pdf',
      fileName: 'Guia.pdf',
      caption: 'Seu guia',
    })
  })

  it('should send a text explaining the problem when the file does not exist', async () => {
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, path.join(temporaryDirs.allowedDir, 'nao-existe.pdf'), 'nao-existe.pdf')

    expectRejectionText(fakeSocket, 'nao-existe.pdf', 'não achei o arquivo')
  })

  it('should send a non-media file as a document with its mimetype when the file is not a pdf', async () => {
    const filePath = await createFile(temporaryDirs.allowedDir, 'notas.txt')
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, filePath, 'notas.txt')

    expect(fakeSocket.sendMessage).toHaveBeenCalledWith(CHAT_JID, {
      document: { url: filePath },
      mimetype: 'text/plain',
      fileName: 'notas.txt',
      caption: undefined,
    })
  })

  it('should send the image as a photo with its caption when the file is an image', async () => {
    const filePath = await createFile(temporaryDirs.allowedDir, 'print.PNG')
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, filePath, 'print.PNG', 'Olha o print')

    expect(fakeSocket.sendMessage).toHaveBeenCalledWith(CHAT_JID, { image: { url: filePath }, mimetype: 'image/png', caption: 'Olha o print' })
  })

  it('should send the video as a video message when the file is an mp4', async () => {
    const filePath = await createFile(temporaryDirs.allowedDir, 'demo.mp4')
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, filePath, 'demo.mp4')

    expect(fakeSocket.sendMessage).toHaveBeenCalledWith(CHAT_JID, { video: { url: filePath }, mimetype: 'video/mp4', caption: undefined })
  })

  it('should send the audio and then its caption as text when the file is an audio with caption', async () => {
    const filePath = await createFile(temporaryDirs.allowedDir, 'nota.mp3')
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, filePath, 'nota.mp3', 'Ouve esse')

    expect(fakeSocket.sendMessage).toHaveBeenNthCalledWith(1, CHAT_JID, { audio: { url: filePath }, mimetype: 'audio/mpeg' })
    expect(fakeSocket.sendMessage).toHaveBeenNthCalledWith(2, CHAT_JID, { text: 'Ouve esse' })
  })

  it('should send an unknown extension as a generic document when the type is not mapped', async () => {
    const filePath = await createFile(temporaryDirs.allowedDir, 'backup.xyz')
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, filePath, 'backup.xyz')

    expect(fakeSocket.sendMessage).toHaveBeenCalledWith(
      CHAT_JID,
      expect.objectContaining({ document: { url: filePath }, mimetype: 'application/octet-stream' }),
    )
  })

  it('should send a text explaining the problem when the pdf is outside the allowed dirs', async () => {
    const filePath = await createFile(temporaryDirs.outsideDir, 'segredo.pdf')
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, filePath, 'segredo.pdf')

    expectRejectionText(fakeSocket, 'segredo.pdf', 'o arquivo está fora das pastas liberadas para envio')
  })

  it('should send a text explaining the problem when the path leaves the allowed dir with ../', async () => {
    await createFile(temporaryDirs.outsideDir, 'segredo.pdf')
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)
    const escapingPath = `${temporaryDirs.allowedDir}/../outside/segredo.pdf`

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, escapingPath, 'segredo.pdf')

    expectRejectionText(fakeSocket, 'segredo.pdf', 'o arquivo está fora das pastas liberadas para envio')
  })

  it('should send a text explaining the problem when a symlink inside the allowed dir points to a pdf outside it', async () => {
    const outsideFilePath = await createFile(temporaryDirs.outsideDir, 'segredo.pdf')
    const symlinkPath = path.join(temporaryDirs.allowedDir, 'atalho.pdf')
    await symlink(outsideFilePath, symlinkPath)
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, symlinkPath, 'atalho.pdf')

    expectRejectionText(fakeSocket, 'atalho.pdf', 'o arquivo está fora das pastas liberadas para envio')
  })

  it('should accept every allowed dir when the list mixes comma and path delimiter separators', async () => {
    const firstFilePath = await createFile(temporaryDirs.allowedDir, 'primeiro.pdf')
    const secondFilePath = await createFile(temporaryDirs.otherAllowedDir, 'segundo.pdf')
    const allowedDirs = `${temporaryDirs.outsideDir}-missing,${temporaryDirs.allowedDir}${path.delimiter}${temporaryDirs.otherAllowedDir}`
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(allowedDirs)

    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, firstFilePath, 'primeiro.pdf')
    await whatsAppBaileysMessengerAdapter.sendDocument(CHAT_JID, secondFilePath, 'segundo.pdf')

    expect(fakeSocket.sendMessage).toHaveBeenNthCalledWith(1, CHAT_JID, expect.objectContaining({ document: { url: firstFilePath } }))
    expect(fakeSocket.sendMessage).toHaveBeenNthCalledWith(2, CHAT_JID, expect.objectContaining({ document: { url: secondFilePath } }))
  })

  it('should send the rejection text to the requester instead of the recipient when a rejection notice chat is given', async () => {
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapter(temporaryDirs.allowedDir)

    await whatsAppBaileysMessengerAdapter.sendDocument(
      RECIPIENT_JID,
      path.join(temporaryDirs.allowedDir, 'nao-existe.pdf'),
      'nao-existe.pdf',
      'Seu guia',
      CHAT_JID,
    )

    expectRejectionText(fakeSocket, 'nao-existe.pdf', 'não achei o arquivo')
  })
})

function buildAdapterWithOnWhatsApp(onWhatsAppResults: { jid: string; exists: boolean }[] | undefined) {
  vi.stubEnv('WHATSAPP_ALLOWED_PHONES', '5511999999999')
  const whatsAppBaileysMessengerAdapter = new WhatsAppBaileysMessengerAdapter()
  const fakeSocket = { getStatus: () => 'open', onWhatsApp: vi.fn(async () => onWhatsAppResults) }
  Reflect.set(whatsAppBaileysMessengerAdapter, 'socket', fakeSocket)
  return { whatsAppBaileysMessengerAdapter, fakeSocket }
}

describe('WhatsAppBaileysMessengerAdapter.resolveChatJid', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('should return the jid confirmed by whatsapp when the phone exists', async () => {
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapterWithOnWhatsApp([{ jid: '554494170056@s.whatsapp.net', exists: true }])

    const chatJid = await whatsAppBaileysMessengerAdapter.resolveChatJid(STARTUP_PHONE)

    expect(fakeSocket.onWhatsApp).toHaveBeenCalledWith(STARTUP_PHONE)
    expect(chatJid).toBe('554494170056@s.whatsapp.net')
  })

  it('should return undefined when the phone does not exist on whatsapp', async () => {
    const { whatsAppBaileysMessengerAdapter } = buildAdapterWithOnWhatsApp([{ jid: '5544994170056@s.whatsapp.net', exists: false }])

    const chatJid = await whatsAppBaileysMessengerAdapter.resolveChatJid(STARTUP_PHONE)

    expect(chatJid).toBeUndefined()
  })

  it('should return undefined when whatsapp returns no result', async () => {
    const { whatsAppBaileysMessengerAdapter } = buildAdapterWithOnWhatsApp(undefined)

    const chatJid = await whatsAppBaileysMessengerAdapter.resolveChatJid(STARTUP_PHONE)

    expect(chatJid).toBeUndefined()
  })
})

function buildAdapterWithLidMapping(phoneJidForLid: string | null) {
  vi.stubEnv('WHATSAPP_ALLOWED_PHONES', '5511999999999')
  const whatsAppBaileysMessengerAdapter = new WhatsAppBaileysMessengerAdapter()
  const fakeSocket = { signalRepository: { lidMapping: { getPNForLID: vi.fn(async () => phoneJidForLid) } } }
  Reflect.set(whatsAppBaileysMessengerAdapter, 'socket', fakeSocket)
  return { whatsAppBaileysMessengerAdapter, fakeSocket }
}

describe('WhatsAppBaileysMessengerAdapter.resolvePhone', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('should return the phone from the jid itself when the jid is a phone jid', async () => {
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapterWithLidMapping(null)

    const phone = await whatsAppBaileysMessengerAdapter.resolvePhone(CHAT_JID)

    expect(phone).toBe('5511999999999')
    expect(fakeSocket.signalRepository.lidMapping.getPNForLID).not.toHaveBeenCalled()
  })

  it('should return the phone mapped to the lid when the jid is a lid', async () => {
    const { whatsAppBaileysMessengerAdapter, fakeSocket } = buildAdapterWithLidMapping('5544994170056@s.whatsapp.net')

    const phone = await whatsAppBaileysMessengerAdapter.resolvePhone(REQUESTER_LID)

    expect(fakeSocket.signalRepository.lidMapping.getPNForLID).toHaveBeenCalledWith(REQUESTER_LID)
    expect(phone).toBe('5544994170056')
  })

  it('should return undefined when the lid has no phone mapping', async () => {
    const { whatsAppBaileysMessengerAdapter } = buildAdapterWithLidMapping(null)

    const phone = await whatsAppBaileysMessengerAdapter.resolvePhone(REQUESTER_LID)

    expect(phone).toBeUndefined()
  })

  it('should return undefined when the jid is a group', async () => {
    const { whatsAppBaileysMessengerAdapter } = buildAdapterWithLidMapping(null)

    const phone = await whatsAppBaileysMessengerAdapter.resolvePhone('120363000000000000@g.us')

    expect(phone).toBeUndefined()
  })
})

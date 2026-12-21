import type { SendStartupAnnouncementUseCase } from '../../application/use-cases/send-startup-announcement.use-case.js'
import { WhatsAppBaileysStartupListener } from './whatsapp-baileys-startup.listener.js'
import type { WhatsAppBaileysMessengerAdapter, WhatsAppConnectionOpenedHandlerType } from './whatsapp-baileys.messenger.adapter.js'

function buildListener() {
  vi.stubEnv('WHATSAPP_ALLOWED_PHONES', '5511999999999')
  vi.stubEnv('WHATSAPP_STARTUP_NOTIFY_PHONE', '5544994170056')
  const connectionOpenedHandlers: WhatsAppConnectionOpenedHandlerType[] = []
  const whatsAppBaileysMessengerAdapter = {
    onConnectionOpened: vi.fn((connectionOpenedHandler: WhatsAppConnectionOpenedHandlerType) => connectionOpenedHandlers.push(connectionOpenedHandler)),
  }
  const sendStartupAnnouncementUseCase = { execute: vi.fn(async () => undefined) }
  const whatsAppBaileysStartupListener = new WhatsAppBaileysStartupListener(
    whatsAppBaileysMessengerAdapter as unknown as WhatsAppBaileysMessengerAdapter,
    sendStartupAnnouncementUseCase as unknown as SendStartupAnnouncementUseCase,
  )
  const openConnection = () => Promise.all(connectionOpenedHandlers.map((connectionOpenedHandler) => connectionOpenedHandler()))
  return { whatsAppBaileysStartupListener, sendStartupAnnouncementUseCase, openConnection }
}

describe('WhatsAppBaileysStartupListener', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('should announce the startup only once when the connection opens more than once', async () => {
    const { whatsAppBaileysStartupListener, sendStartupAnnouncementUseCase, openConnection } = buildListener()
    whatsAppBaileysStartupListener.onModuleInit()

    await openConnection()
    await openConnection()

    expect(sendStartupAnnouncementUseCase.execute).toHaveBeenCalledExactlyOnceWith('5544994170056')
  })
})

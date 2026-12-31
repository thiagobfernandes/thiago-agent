import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import { SendStartupAnnouncementUseCase } from './send-startup-announcement.use-case.js'

const PHONE = '5544994170056'
const STARTUP_TEXT_PATTERN = /^James trouxe a salada de fruta e está on-line às \d{2}:\d{2} do dia \d{2}\/\d{2}$/

function buildUseCase(resolvedChatJid: string | undefined, sendText = vi.fn(async () => undefined)) {
  const whatsAppMessenger = {
    sendText,
    sendDocument: vi.fn(async () => undefined),
    resolveChatJid: vi.fn(async () => resolvedChatJid),
    resolvePhone: vi.fn(async () => undefined),
    resolveConversationJid: vi.fn(async () => undefined),
  } satisfies WhatsAppMessengerPort
  return { whatsAppMessenger, sendStartupAnnouncementUseCase: new SendStartupAnnouncementUseCase(whatsAppMessenger) }
}

describe('SendStartupAnnouncementUseCase', () => {
  it('should send the startup text to the jid confirmed by whatsapp when the phone is resolved', async () => {
    const { whatsAppMessenger, sendStartupAnnouncementUseCase } = buildUseCase('554494170056@s.whatsapp.net')

    await sendStartupAnnouncementUseCase.execute(PHONE)

    expect(whatsAppMessenger.resolveChatJid).toHaveBeenCalledWith(PHONE)
    expect(whatsAppMessenger.sendText).toHaveBeenCalledWith('554494170056@s.whatsapp.net', expect.stringMatching(STARTUP_TEXT_PATTERN))
  })

  it('should fall back to the default phone jid when whatsapp does not confirm the phone', async () => {
    const { whatsAppMessenger, sendStartupAnnouncementUseCase } = buildUseCase(undefined)

    await sendStartupAnnouncementUseCase.execute(PHONE)

    expect(whatsAppMessenger.sendText).toHaveBeenCalledWith('5544994170056@s.whatsapp.net', expect.stringMatching(STARTUP_TEXT_PATTERN))
  })

  it('should not throw when sending the startup text fails', async () => {
    const sendText = vi.fn(async (): Promise<undefined> => {
      throw new Error('whatsapp connection is not open')
    })
    const { sendStartupAnnouncementUseCase } = buildUseCase('5544994170056@s.whatsapp.net', sendText)

    await expect(sendStartupAnnouncementUseCase.execute(PHONE)).resolves.toBeUndefined()
    expect(sendText).toHaveBeenCalledTimes(1)
  })
})

describe('SendStartupAnnouncementUseCase after a deploy', () => {
  it('should append the last deploy result to the on-line announcement', async () => {
    const whatsAppMessenger = { sendText: vi.fn(async () => undefined), resolveChatJid: vi.fn(async () => '5500000000000@s.whatsapp.net') }
    const consumeSelfDeployResult = { execute: vi.fn(async () => 'OK: nous/nous-040 no ar (versão abc1234, antes def5678).') }
    const useCase = new SendStartupAnnouncementUseCase(whatsAppMessenger as never, consumeSelfDeployResult as never)

    await useCase.execute('5500000000000')

    expect(whatsAppMessenger.sendText).toHaveBeenCalledWith(
      '5500000000000@s.whatsapp.net',
      expect.stringMatching(/on-line[\s\S]*\n\nDeploy: OK: nous\/nous-040 no ar/),
    )
  })
})

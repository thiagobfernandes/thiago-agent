import { Logger } from '@nestjs/common'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { isSamePhone } from '../../domain/brazilian-phone.normalizer.js'
import { WhatsAppAccessPolicyPort } from '../../domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import { WhatsAppRecipientAuthorizerService } from '../services/whatsapp-recipient-authorizer.service.js'
import { SendWhatsAppMessageUseCase } from './send-whatsapp-message.use-case.js'

const REQUESTER_JID = '123456789012345@lid'
const OWNER_PHONE = '5544994170056'
const OWNER_PHONE_WITHOUT_NINTH_DIGIT = '554494170056'
const OTHER_REQUESTER_PHONE = '5511999999999'
const PAULO_PHONE = '554494449621'
const PAULO_JID = '5544994449621@s.whatsapp.net'
const STRANGER_PHONE = '5511988887777'
const STRANGER_JID = '5511988887777@s.whatsapp.net'
const MESSAGE_TEXT = 'E aí, Paulão! Tudo certo?'
const INTERNATIONAL_PHONE = '351912345678'
const INTERNATIONAL_JID = '351912345678@s.whatsapp.net'
const INTRODUCTION_TEXT =
  'E aí! Aqui é o James, o assistente do Thiago no WhatsApp 🤖 Ele pediu pra eu me apresentar: eu tiro dúvida sobre arquivos e código, toco tarefas no PC dele e mando PDF e outros arquivos por aqui. Ah, e ele mandou perguntar: o Papai Noel já pediu autorização pra pousar o trenó nessa pista aí na tua cabeça? 🛷✈️😂'
const REQUESTER_NOT_OWNER_TEXT = 'só o dono pode me pedir pra mandar mensagem pra outra pessoa'
const RECIPIENT_PROTECTED_TEXT = 'esse número é protegido e não recebe mensagem a pedido de outras pessoas'

type BuildUseCaseOptionsType = {
  requesterPhone?: string
  protectedPhones?: string[]
  existingJids?: Record<string, string>
}

function buildUseCase({ requesterPhone = OWNER_PHONE, protectedPhones = [OWNER_PHONE], existingJids = {} }: BuildUseCaseOptionsType = {}) {
  const whatsAppMessenger = {
    sendText: vi.fn(async () => undefined),
    sendDocument: vi.fn(async () => undefined),
    resolveChatJid: vi.fn(async (phone: string) => existingJids[phone]),
    resolvePhone: vi.fn(async (): Promise<string | undefined> => requesterPhone),
    resolveConversationJid: vi.fn(async () => undefined),
  } satisfies WhatsAppMessengerPort
  const whatsAppAccessPolicy = {
    isAllowedSender: () => true,
    isOwner: (phone: string) => isSamePhone(OWNER_PHONE, phone),
    isProtectedRecipient: (phone: string) => protectedPhones.some((protectedPhone) => isSamePhone(protectedPhone, phone)),
    findOwnerPhone: () => undefined,
  } satisfies WhatsAppAccessPolicyPort
  const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
  const sendWhatsAppMessageUseCase = new SendWhatsAppMessageUseCase(
    whatsAppMessenger,
    new WhatsAppRecipientAuthorizerService(whatsAppMessenger, whatsAppAccessPolicy),
  )
  return { sendWhatsAppMessageUseCase, whatsAppMessenger, warnSpy }
}

const sendWhatsAppMessageDTO = { chatJid: REQUESTER_JID, text: MESSAGE_TEXT }

function expectRecipientRejected(
  buildResult: ReturnType<typeof buildUseCase>,
  rejectionReason: string,
  reasonText: string,
  recipientPhoneSuffix = '9621',
): void {
  expect(buildResult.warnSpy).toHaveBeenCalledWith({
    event: LogEventEnum.WHATSAPP_MESSAGE_RECIPIENT_REJECTED,
    rejectionReason,
    recipientPhoneSuffix,
  })
  expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledTimes(1)
  expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledWith(
    REQUESTER_JID,
    `Não mandei a mensagem para o contato final ${recipientPhoneSuffix}: ${reasonText}.`,
  )
}

function expectSentBackToRequester(buildResult: ReturnType<typeof buildUseCase>): void {
  expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledTimes(1)
  expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledWith(REQUESTER_JID, MESSAGE_TEXT)
  expect(buildResult.whatsAppMessenger.resolveChatJid).not.toHaveBeenCalled()
  expect(buildResult.warnSpy).not.toHaveBeenCalled()
}

describe('SendWhatsAppMessageUseCase', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should send the text to the requester chat when there is no recipient phone', async () => {
    const { sendWhatsAppMessageUseCase, whatsAppMessenger } = buildUseCase()

    await sendWhatsAppMessageUseCase.execute(sendWhatsAppMessageDTO)

    expect(whatsAppMessenger.sendText).toHaveBeenCalledWith(REQUESTER_JID, MESSAGE_TEXT)
    expect(whatsAppMessenger.resolvePhone).not.toHaveBeenCalled()
  })

  it('should send the text to any phone confirmed by whatsapp when the owner asks for a third party', async () => {
    const buildResult = buildUseCase({ existingJids: { [STRANGER_PHONE]: STRANGER_JID } })

    await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone: STRANGER_PHONE })

    expect(buildResult.whatsAppMessenger.resolvePhone).toHaveBeenCalledWith(REQUESTER_JID)
    expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledTimes(1)
    expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledWith(STRANGER_JID, MESSAGE_TEXT)
    expect(buildResult.warnSpy).not.toHaveBeenCalled()
  })

  it('should send the exact text with emojis to an international phone checking whatsapp only once when the owner asks for it', async () => {
    const buildResult = buildUseCase({ existingJids: { [INTERNATIONAL_PHONE]: INTERNATIONAL_JID } })

    await buildResult.sendWhatsAppMessageUseCase.execute({ chatJid: REQUESTER_JID, text: INTRODUCTION_TEXT, recipientPhone: INTERNATIONAL_PHONE })

    expect(buildResult.whatsAppMessenger.resolveChatJid).toHaveBeenCalledTimes(1)
    expect(buildResult.whatsAppMessenger.resolveChatJid).toHaveBeenCalledWith(INTERNATIONAL_PHONE)
    expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledTimes(1)
    expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledWith(INTERNATIONAL_JID, INTRODUCTION_TEXT)
    expect(buildResult.warnSpy).not.toHaveBeenCalled()
  })

  it('should block the text to an international phone when a non owner asks for it', async () => {
    const buildResult = buildUseCase({ requesterPhone: OTHER_REQUESTER_PHONE, existingJids: { [INTERNATIONAL_PHONE]: INTERNATIONAL_JID } })

    await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone: INTERNATIONAL_PHONE })

    expectRecipientRejected(buildResult, 'requester_not_owner', REQUESTER_NOT_OWNER_TEXT, '5678')
    expect(buildResult.whatsAppMessenger.resolveChatJid).not.toHaveBeenCalled()
  })

  it('should send the text when the owner lid resolves to the phone without the ninth digit', async () => {
    const buildResult = buildUseCase({ requesterPhone: OWNER_PHONE_WITHOUT_NINTH_DIGIT, existingJids: { '5544994449621': PAULO_JID } })

    await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone: PAULO_PHONE })

    expect(buildResult.whatsAppMessenger.resolveChatJid).toHaveBeenNthCalledWith(1, '554494449621')
    expect(buildResult.whatsAppMessenger.resolveChatJid).toHaveBeenNthCalledWith(2, '5544994449621')
    expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledWith(PAULO_JID, MESSAGE_TEXT)
  })

  it('should send the text to a protected phone when the owner asks for it', async () => {
    const buildResult = buildUseCase({ protectedPhones: [OWNER_PHONE, '5544994449621'], existingJids: { '5544994449621': PAULO_JID } })

    await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone: PAULO_PHONE })

    expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledWith(PAULO_JID, MESSAGE_TEXT)
    expect(buildResult.warnSpy).not.toHaveBeenCalled()
  })

  it.each([OWNER_PHONE, OWNER_PHONE_WITHOUT_NINTH_DIGIT])(
    'should send the text back to the requester chat when the owner asks for the own phone %s',
    async (recipientPhone) => {
      const buildResult = buildUseCase()

      await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone })

      expectSentBackToRequester(buildResult)
    },
  )

  it('should send the text back to the requester chat when a non owner asks for the own phone', async () => {
    const buildResult = buildUseCase({ requesterPhone: '5544988887777' })

    await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone: '554488887777' })

    expectSentBackToRequester(buildResult)
  })

  it('should block the text, warn and notify the requester when a non owner asks for a third party', async () => {
    const buildResult = buildUseCase({ requesterPhone: OTHER_REQUESTER_PHONE, existingJids: { '5544994449621': PAULO_JID } })

    await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone: PAULO_PHONE })

    expectRecipientRejected(buildResult, 'requester_not_owner', REQUESTER_NOT_OWNER_TEXT)
    expect(buildResult.whatsAppMessenger.resolveChatJid).not.toHaveBeenCalled()
  })

  it.each([OWNER_PHONE, OWNER_PHONE_WITHOUT_NINTH_DIGIT])(
    'should block the text as protected when a non owner asks for the owner phone %s',
    async (recipientPhone) => {
      const buildResult = buildUseCase({ requesterPhone: OTHER_REQUESTER_PHONE, existingJids: { [OWNER_PHONE]: `${OWNER_PHONE}@s.whatsapp.net` } })

      await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone })

      expectRecipientRejected(buildResult, 'recipient_protected', RECIPIENT_PROTECTED_TEXT, '0056')
      expect(buildResult.whatsAppMessenger.resolveChatJid).not.toHaveBeenCalled()
    },
  )

  it('should block the text as protected when a non owner asks for a configured protected phone', async () => {
    const buildResult = buildUseCase({ requesterPhone: OTHER_REQUESTER_PHONE, protectedPhones: [OWNER_PHONE, '5544994449621'] })

    await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone: PAULO_PHONE })

    expectRecipientRejected(buildResult, 'recipient_protected', RECIPIENT_PROTECTED_TEXT)
  })

  it('should block the text as not owner when the requester phone cannot be resolved', async () => {
    const buildResult = buildUseCase({ existingJids: { '5544994449621': PAULO_JID } })
    buildResult.whatsAppMessenger.resolvePhone.mockResolvedValueOnce(undefined)

    await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone: PAULO_PHONE })

    expectRecipientRejected(buildResult, 'requester_not_owner', REQUESTER_NOT_OWNER_TEXT)
    expect(buildResult.whatsAppMessenger.resolveChatJid).not.toHaveBeenCalled()
  })

  it('should block the text without throwing when no form of the phone exists on whatsapp', async () => {
    const buildResult = buildUseCase()

    await expect(buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone: PAULO_PHONE })).resolves.toBeUndefined()

    expect(buildResult.whatsAppMessenger.resolveChatJid).toHaveBeenCalledTimes(2)
    expectRecipientRejected(buildResult, 'recipient_not_on_whatsapp', 'não achei esse número no WhatsApp')
  })

  it('should not log the full phone nor the text when the message is rejected', async () => {
    const buildResult = buildUseCase({ requesterPhone: OTHER_REQUESTER_PHONE })

    await buildResult.sendWhatsAppMessageUseCase.execute({ ...sendWhatsAppMessageDTO, recipientPhone: PAULO_PHONE })

    const loggedFields = JSON.stringify(buildResult.warnSpy.mock.calls)
    expect(loggedFields).not.toContain(PAULO_PHONE)
    expect(loggedFields).not.toContain(MESSAGE_TEXT)
  })
})

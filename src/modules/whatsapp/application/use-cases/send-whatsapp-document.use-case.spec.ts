import { Logger } from '@nestjs/common'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { isSamePhone } from '../../domain/brazilian-phone.normalizer.js'
import { WhatsAppAccessPolicyPort } from '../../domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import { WhatsAppRecipientAuthorizerService } from '../services/whatsapp-recipient-authorizer.service.js'
import { SendWhatsAppDocumentUseCase } from './send-whatsapp-document.use-case.js'

const REQUESTER_JID = '123456789012345@lid'
const OWNER_PHONE = '5544994170056'
const OWNER_PHONE_WITHOUT_NINTH_DIGIT = '554494170056'
const OTHER_REQUESTER_PHONE = '5511999999999'
const PAULO_PHONE = '554494449621'
const PAULO_JID = '5544994449621@s.whatsapp.net'
const STRANGER_PHONE = '5511988887777'
const STRANGER_JID = '5511988887777@s.whatsapp.net'
const FILE_PATH = '/home/thiagobfer/dev/agent-workspace/guia-james/guia-james.pdf'
const CAPTION = 'E aí, Paulão!'
const REQUESTER_NOT_OWNER_TEXT = 'só o dono pode me pedir pra mandar arquivo pra outra pessoa, mas se quiser eu mando pra você mesmo'
const RECIPIENT_PROTECTED_TEXT = 'esse número é protegido e não recebe arquivo a pedido de outras pessoas'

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
  const sendWhatsAppDocumentUseCase = new SendWhatsAppDocumentUseCase(
    whatsAppMessenger,
    new WhatsAppRecipientAuthorizerService(whatsAppMessenger, whatsAppAccessPolicy),
  )
  return { sendWhatsAppDocumentUseCase, whatsAppMessenger, warnSpy }
}

const sendWhatsAppDocumentDTO = { chatJid: REQUESTER_JID, filePath: FILE_PATH, fileName: 'guia-james.pdf', caption: CAPTION }

function expectRecipientRejected(
  buildResult: ReturnType<typeof buildUseCase>,
  rejectionReason: string,
  reasonText: string,
  recipientPhoneSuffix = '9621',
): void {
  expect(buildResult.whatsAppMessenger.sendDocument).not.toHaveBeenCalled()
  expect(buildResult.warnSpy).toHaveBeenCalledWith({
    event: LogEventEnum.WHATSAPP_DOCUMENT_RECIPIENT_REJECTED,
    rejectionReason,
    recipientPhoneSuffix,
  })
  expect(buildResult.whatsAppMessenger.sendText).toHaveBeenCalledWith(
    REQUESTER_JID,
    `Não mandei o arquivo "guia-james.pdf" para o contato final ${recipientPhoneSuffix}: ${reasonText}.`,
  )
}

function expectSentBackToRequester(buildResult: ReturnType<typeof buildUseCase>): void {
  expect(buildResult.whatsAppMessenger.sendDocument).toHaveBeenCalledWith(REQUESTER_JID, FILE_PATH, 'guia-james.pdf', CAPTION)
  expect(buildResult.whatsAppMessenger.resolveChatJid).not.toHaveBeenCalled()
  expect(buildResult.whatsAppMessenger.sendText).not.toHaveBeenCalled()
  expect(buildResult.warnSpy).not.toHaveBeenCalled()
}

describe('SendWhatsAppDocumentUseCase', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should send the document to the requester chat when there is no recipient phone', async () => {
    const { sendWhatsAppDocumentUseCase, whatsAppMessenger } = buildUseCase()

    await sendWhatsAppDocumentUseCase.execute(sendWhatsAppDocumentDTO)

    expect(whatsAppMessenger.sendDocument).toHaveBeenCalledWith(REQUESTER_JID, FILE_PATH, 'guia-james.pdf', CAPTION)
    expect(whatsAppMessenger.resolvePhone).not.toHaveBeenCalled()
  })

  it('should send the document to any phone confirmed by whatsapp when the owner asks for a recipient outside any list', async () => {
    const buildResult = buildUseCase({ existingJids: { [STRANGER_PHONE]: STRANGER_JID } })

    await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: STRANGER_PHONE })

    expect(buildResult.whatsAppMessenger.resolvePhone).toHaveBeenCalledWith(REQUESTER_JID)
    expect(buildResult.whatsAppMessenger.sendDocument).toHaveBeenCalledWith(STRANGER_JID, FILE_PATH, 'guia-james.pdf', CAPTION, REQUESTER_JID)
    expect(buildResult.whatsAppMessenger.sendText).not.toHaveBeenCalled()
  })

  it('should send the document when the owner lid resolves to the phone without the ninth digit', async () => {
    const buildResult = buildUseCase({ requesterPhone: OWNER_PHONE_WITHOUT_NINTH_DIGIT, existingJids: { [STRANGER_PHONE]: STRANGER_JID } })

    await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: STRANGER_PHONE })

    expect(buildResult.whatsAppMessenger.sendDocument).toHaveBeenCalledWith(STRANGER_JID, FILE_PATH, 'guia-james.pdf', CAPTION, REQUESTER_JID)
  })

  it('should send the document to the jid confirmed by whatsapp when the owner asks for paulo', async () => {
    const buildResult = buildUseCase({ existingJids: { '5544994449621': PAULO_JID } })

    await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: PAULO_PHONE })

    expect(buildResult.whatsAppMessenger.resolveChatJid).toHaveBeenNthCalledWith(1, '554494449621')
    expect(buildResult.whatsAppMessenger.resolveChatJid).toHaveBeenNthCalledWith(2, '5544994449621')
    expect(buildResult.whatsAppMessenger.sendDocument).toHaveBeenCalledWith(PAULO_JID, FILE_PATH, 'guia-james.pdf', CAPTION, REQUESTER_JID)
    expect(buildResult.whatsAppMessenger.sendText).not.toHaveBeenCalled()
  })

  it('should use the first form found on whatsapp when the phone without the ninth digit exists', async () => {
    const buildResult = buildUseCase({ existingJids: { '554494449621': '554494449621@s.whatsapp.net' } })

    await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: '+55 44 99444-9621' })

    expect(buildResult.whatsAppMessenger.resolveChatJid).toHaveBeenCalledTimes(2)
    expect(buildResult.whatsAppMessenger.sendDocument).toHaveBeenCalledWith('554494449621@s.whatsapp.net', FILE_PATH, 'guia-james.pdf', CAPTION, REQUESTER_JID)
  })

  it('should block the document, warn and notify the requester when a non owner asks for a third party', async () => {
    const buildResult = buildUseCase({ requesterPhone: OTHER_REQUESTER_PHONE, existingJids: { '5544994449621': PAULO_JID } })

    await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: PAULO_PHONE })

    expectRecipientRejected(buildResult, 'requester_not_owner', REQUESTER_NOT_OWNER_TEXT)
    expect(buildResult.whatsAppMessenger.resolveChatJid).not.toHaveBeenCalled()
  })

  it.each([OWNER_PHONE, OWNER_PHONE_WITHOUT_NINTH_DIGIT])(
    'should block the document as protected when a non owner asks for the owner phone %s',
    async (recipientPhone) => {
      const buildResult = buildUseCase({ requesterPhone: OTHER_REQUESTER_PHONE, existingJids: { [OWNER_PHONE]: `${OWNER_PHONE}@s.whatsapp.net` } })

      await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone })

      expectRecipientRejected(buildResult, 'recipient_protected', RECIPIENT_PROTECTED_TEXT, '0056')
      expect(buildResult.whatsAppMessenger.resolveChatJid).not.toHaveBeenCalled()
    },
  )

  it('should send the document to a protected phone when the owner asks for it', async () => {
    const buildResult = buildUseCase({ protectedPhones: [OWNER_PHONE, '5544994449621'], existingJids: { '5544994449621': PAULO_JID } })

    await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: PAULO_PHONE })

    expect(buildResult.whatsAppMessenger.sendDocument).toHaveBeenCalledWith(PAULO_JID, FILE_PATH, 'guia-james.pdf', CAPTION, REQUESTER_JID)
    expect(buildResult.warnSpy).not.toHaveBeenCalled()
  })

  it('should block the document as protected when a non owner asks for a configured protected phone', async () => {
    const buildResult = buildUseCase({ requesterPhone: OTHER_REQUESTER_PHONE, protectedPhones: [OWNER_PHONE, '5544994449621'] })

    await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: PAULO_PHONE })

    expectRecipientRejected(buildResult, 'recipient_protected', RECIPIENT_PROTECTED_TEXT)
  })

  it.each([
    { requesterPhone: OTHER_REQUESTER_PHONE, recipientPhone: OTHER_REQUESTER_PHONE },
    { requesterPhone: '5544988887777', recipientPhone: '554488887777' },
    { requesterPhone: '554488887777', recipientPhone: '+55 44 98888-7777' },
  ])(
    'should send the document back to the requester chat when a non owner lid resolves to $requesterPhone and asks for $recipientPhone',
    async ({ requesterPhone, recipientPhone }) => {
      const buildResult = buildUseCase({ requesterPhone })

      await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone })

      expect(buildResult.whatsAppMessenger.resolvePhone).toHaveBeenCalledWith(REQUESTER_JID)
      expectSentBackToRequester(buildResult)
    },
  )

  it('should send the document back to the requester chat when the owner asks for the own phone without the ninth digit', async () => {
    const buildResult = buildUseCase()

    await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: OWNER_PHONE_WITHOUT_NINTH_DIGIT })

    expectSentBackToRequester(buildResult)
  })

  it('should block the document when the requester phone cannot be resolved', async () => {
    const buildResult = buildUseCase({ existingJids: { '5544994449621': PAULO_JID } })
    buildResult.whatsAppMessenger.resolvePhone.mockResolvedValueOnce(undefined)

    await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: PAULO_PHONE })

    expectRecipientRejected(buildResult, 'requester_not_owner', REQUESTER_NOT_OWNER_TEXT)
  })

  it('should block the document and notify the requester when no form of the phone exists on whatsapp', async () => {
    const buildResult = buildUseCase()

    await expect(buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: PAULO_PHONE })).resolves.toBeUndefined()

    expect(buildResult.whatsAppMessenger.resolveChatJid).toHaveBeenCalledTimes(2)
    expectRecipientRejected(buildResult, 'recipient_not_on_whatsapp', 'não achei esse número no WhatsApp')
  })

  it('should not throw when a non owner request is rejected', async () => {
    const buildResult = buildUseCase({ requesterPhone: OTHER_REQUESTER_PHONE })

    await expect(buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: OWNER_PHONE })).resolves.toBeUndefined()
  })

  it('should not log the full phone, the file path nor the caption when the document is rejected', async () => {
    const buildResult = buildUseCase({ requesterPhone: OTHER_REQUESTER_PHONE })

    await buildResult.sendWhatsAppDocumentUseCase.execute({ ...sendWhatsAppDocumentDTO, recipientPhone: PAULO_PHONE })

    const loggedFields = JSON.stringify(buildResult.warnSpy.mock.calls)
    expect(loggedFields).not.toContain(PAULO_PHONE)
    expect(loggedFields).not.toContain(FILE_PATH)
    expect(loggedFields).not.toContain(CAPTION)
  })
})

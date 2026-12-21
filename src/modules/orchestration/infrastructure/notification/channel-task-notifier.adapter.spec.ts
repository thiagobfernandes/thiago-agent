import type { RecordAssistantMessageUseCase } from '../../../conversations/index.js'
import { TaskOriginEnum } from '../../../tasks/index.js'
import type { SendWhatsAppDocumentUseCase, SendWhatsAppMessageUseCase } from '../../../whatsapp/index.js'
import { ChannelTaskNotifierAdapter } from './channel-task-notifier.adapter.js'

function buildChannelTaskNotifier() {
  const sendWhatsAppMessageUseCase = { execute: vi.fn(async () => undefined) }
  const sendWhatsAppDocumentUseCase = { execute: vi.fn(async () => undefined) }
  const recordAssistantMessageUseCase = { execute: vi.fn(async () => undefined) }
  const channelTaskNotifierAdapter = new ChannelTaskNotifierAdapter(
    sendWhatsAppMessageUseCase as unknown as SendWhatsAppMessageUseCase,
    sendWhatsAppDocumentUseCase as unknown as SendWhatsAppDocumentUseCase,
    recordAssistantMessageUseCase as unknown as RecordAssistantMessageUseCase,
  )
  return { channelTaskNotifierAdapter, sendWhatsAppMessageUseCase, sendWhatsAppDocumentUseCase, recordAssistantMessageUseCase }
}

const taskDocumentNotification = {
  taskId: 'task-1',
  requesterId: '5511999999999@s.whatsapp.net',
  filePath: '/tmp/docs/guia.pdf',
  fileName: 'guia.pdf',
  caption: 'Seu guia',
}

describe('ChannelTaskNotifierAdapter.notifyDocument', () => {
  it('should send the document without recording it in the history when the origin is whatsapp', async () => {
    const { channelTaskNotifierAdapter, sendWhatsAppDocumentUseCase, recordAssistantMessageUseCase } = buildChannelTaskNotifier()

    await channelTaskNotifierAdapter.notifyDocument({ ...taskDocumentNotification, origin: TaskOriginEnum.WHATSAPP })

    expect(sendWhatsAppDocumentUseCase.execute).toHaveBeenCalledWith({
      chatJid: '5511999999999@s.whatsapp.net',
      filePath: '/tmp/docs/guia.pdf',
      fileName: 'guia.pdf',
      caption: 'Seu guia',
      recipientPhone: undefined,
    })
    expect(recordAssistantMessageUseCase.execute).not.toHaveBeenCalled()
  })

  it('should pass the recipient phone along with the requester chat when the attachment has a recipient', async () => {
    const { channelTaskNotifierAdapter, sendWhatsAppDocumentUseCase } = buildChannelTaskNotifier()

    await channelTaskNotifierAdapter.notifyDocument({ ...taskDocumentNotification, origin: TaskOriginEnum.WHATSAPP, recipientPhone: '554494449621' })

    expect(sendWhatsAppDocumentUseCase.execute).toHaveBeenCalledWith({
      chatJid: '5511999999999@s.whatsapp.net',
      filePath: '/tmp/docs/guia.pdf',
      fileName: 'guia.pdf',
      caption: 'Seu guia',
      recipientPhone: '554494449621',
    })
  })

  it('should not send the document when the origin is not whatsapp', async () => {
    const { channelTaskNotifierAdapter, sendWhatsAppDocumentUseCase } = buildChannelTaskNotifier()

    await channelTaskNotifierAdapter.notifyDocument({ ...taskDocumentNotification, origin: TaskOriginEnum.API })

    expect(sendWhatsAppDocumentUseCase.execute).not.toHaveBeenCalled()
  })
})

const taskMessageNotification = {
  taskId: 'task-1',
  requesterId: '5511999999999@s.whatsapp.net',
  recipientPhone: '351912345678',
  text: 'Oi! Aqui é o James 🤖',
}

describe('ChannelTaskNotifierAdapter.notifyMessage', () => {
  it('should send the text to the recipient phone without recording it in the history when the origin is whatsapp', async () => {
    const { channelTaskNotifierAdapter, sendWhatsAppMessageUseCase, recordAssistantMessageUseCase } = buildChannelTaskNotifier()

    await channelTaskNotifierAdapter.notifyMessage({ ...taskMessageNotification, origin: TaskOriginEnum.WHATSAPP })

    expect(sendWhatsAppMessageUseCase.execute).toHaveBeenCalledWith({
      chatJid: '5511999999999@s.whatsapp.net',
      text: 'Oi! Aqui é o James 🤖',
      recipientPhone: '351912345678',
    })
    expect(recordAssistantMessageUseCase.execute).not.toHaveBeenCalled()
  })

  it('should not send the text when the origin is not whatsapp', async () => {
    const { channelTaskNotifierAdapter, sendWhatsAppMessageUseCase } = buildChannelTaskNotifier()

    await channelTaskNotifierAdapter.notifyMessage({ ...taskMessageNotification, origin: TaskOriginEnum.API })

    expect(sendWhatsAppMessageUseCase.execute).not.toHaveBeenCalled()
  })
})

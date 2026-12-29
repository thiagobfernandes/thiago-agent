import { Injectable } from '@nestjs/common'
import { ConversationChannelEnum, RecordAssistantMessageUseCase } from '../../../conversations/index.js'
import { TaskOriginEnum } from '../../../tasks/index.js'
import { SendWhatsAppDocumentUseCase, SendWhatsAppMessageUseCase } from '../../../whatsapp/index.js'
import { TaskNotifierPort } from '../../domain/ports/task-notifier.port.js'
import type { TaskDocumentNotificationType } from '../../domain/types/task-document-notification.type.js'
import type { TaskMessageNotificationType } from '../../domain/types/task-message-notification.type.js'
import type { TaskNotificationType } from '../../domain/types/task-notification.type.js'

@Injectable()
export class ChannelTaskNotifierAdapter extends TaskNotifierPort {
  constructor(
    private readonly sendWhatsAppMessageUseCase: SendWhatsAppMessageUseCase,
    private readonly sendWhatsAppDocumentUseCase: SendWhatsAppDocumentUseCase,
    private readonly recordAssistantMessageUseCase: RecordAssistantMessageUseCase,
  ) {
    super()
  }

  // Tasks criadas pela API não têm canal de resposta: o cliente consulta GET /tasks/:taskId.
  // No WhatsApp o resultado também entra no histórico, para o agente conversacional saber o que já terminou.
  async notify(taskNotification: TaskNotificationType): Promise<void> {
    if (!isWhatsAppRequester(taskNotification)) return
    await this.sendWhatsAppMessageUseCase.execute({ chatJid: taskNotification.requesterId, text: taskNotification.text })
    if (taskNotification.transient) return
    await this.recordAssistantMessageUseCase.execute({
      channel: ConversationChannelEnum.WHATSAPP,
      requesterId: taskNotification.requesterId,
      text: taskNotification.text,
      taskId: taskNotification.taskId,
    })
  }

  // O PDF não entra no histórico: a mensagem final, já gravada, descreve o que foi entregue.
  // O chatJid é sempre o do solicitante; o destino opcional (recipientPhone) é validado no módulo whatsapp.
  async notifyDocument(taskDocumentNotification: TaskDocumentNotificationType): Promise<void> {
    if (!isWhatsAppRequester(taskDocumentNotification)) return
    await this.sendWhatsAppDocumentUseCase.execute({
      chatJid: taskDocumentNotification.requesterId,
      filePath: taskDocumentNotification.filePath,
      fileName: taskDocumentNotification.fileName,
      caption: taskDocumentNotification.caption,
      recipientPhone: taskDocumentNotification.recipientPhone,
    })
  }

  // O texto a terceiros não entra no histórico: a mensagem final, já gravada, descreve o que foi enviado.
  // O chatJid é o do solicitante; o recipientPhone é validado no módulo whatsapp com as mesmas regras dos arquivos.
  async notifyMessage(taskMessageNotification: TaskMessageNotificationType): Promise<void> {
    if (!isWhatsAppRequester(taskMessageNotification)) return
    await this.sendWhatsAppMessageUseCase.execute({
      chatJid: taskMessageNotification.requesterId,
      text: taskMessageNotification.text,
      recipientPhone: taskMessageNotification.recipientPhone,
    })
  }
}

function isWhatsAppRequester<Notification extends { origin: TaskOriginEnum; requesterId?: string }>(
  notification: Notification,
): notification is Notification & { requesterId: string } {
  return notification.origin === TaskOriginEnum.WHATSAPP && Boolean(notification.requesterId)
}

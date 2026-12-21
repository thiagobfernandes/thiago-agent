import { Injectable, Logger } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { WHATSAPP_RECIPIENT_REJECTION_TEXTS, WhatsAppRecipientRejectionEnum } from '../../domain/enums/whatsapp-recipient-rejection.enum.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import { SendWhatsAppDocumentDTO } from '../dtos/send-whatsapp-document.dto.js'
import { WhatsAppRecipientAuthorizerService } from '../services/whatsapp-recipient-authorizer.service.js'

@Injectable()
export class SendWhatsAppDocumentUseCase implements UseCasePort<SendWhatsAppDocumentDTO, void> {
  private readonly logger = new Logger(SendWhatsAppDocumentUseCase.name)

  constructor(
    private readonly whatsAppMessenger: WhatsAppMessengerPort,
    private readonly whatsAppRecipientAuthorizer: WhatsAppRecipientAuthorizerService,
  ) {}

  async execute(sendWhatsAppDocumentDTO: SendWhatsAppDocumentDTO): Promise<void> {
    if (!sendWhatsAppDocumentDTO.recipientPhone) {
      await this.sendToRequester(sendWhatsAppDocumentDTO)
      return
    }
    await this.sendToRecipient(sendWhatsAppDocumentDTO, sendWhatsAppDocumentDTO.recipientPhone)
  }

  private async sendToRequester(sendWhatsAppDocumentDTO: SendWhatsAppDocumentDTO): Promise<void> {
    await this.whatsAppMessenger.sendDocument(
      sendWhatsAppDocumentDTO.chatJid,
      sendWhatsAppDocumentDTO.filePath,
      sendWhatsAppDocumentDTO.fileName,
      sendWhatsAppDocumentDTO.caption,
    )
  }

  // Envio a terceiro é recusado sem exceção: a task já terminou e o solicitante só recebe o aviso do motivo.
  private async sendToRecipient(sendWhatsAppDocumentDTO: SendWhatsAppDocumentDTO, recipientPhone: string): Promise<void> {
    const authorization = await this.whatsAppRecipientAuthorizer.authorize(sendWhatsAppDocumentDTO.chatJid, recipientPhone)
    if ('rejectionReason' in authorization) {
      await this.rejectRecipient(sendWhatsAppDocumentDTO, authorization.recipientPhoneSuffix, authorization.rejectionReason)
      return
    }
    if (authorization.isRequesterChat) {
      await this.sendToRequester(sendWhatsAppDocumentDTO)
      return
    }
    await this.whatsAppMessenger.sendDocument(
      authorization.recipientJid,
      sendWhatsAppDocumentDTO.filePath,
      sendWhatsAppDocumentDTO.fileName,
      sendWhatsAppDocumentDTO.caption,
      sendWhatsAppDocumentDTO.chatJid,
    )
  }

  // No log só o motivo e o final do número: nada de número completo, caminho do arquivo ou legenda.
  private async rejectRecipient(
    sendWhatsAppDocumentDTO: SendWhatsAppDocumentDTO,
    recipientPhoneSuffix: string,
    rejectionReason: WhatsAppRecipientRejectionEnum,
  ): Promise<void> {
    this.logger.warn({ event: LogEventEnum.WHATSAPP_DOCUMENT_RECIPIENT_REJECTED, rejectionReason, recipientPhoneSuffix })
    await this.whatsAppMessenger.sendText(
      sendWhatsAppDocumentDTO.chatJid,
      buildRecipientRejectedText(sendWhatsAppDocumentDTO.fileName, recipientPhoneSuffix, rejectionReason),
    )
  }
}

function buildRecipientRejectedText(fileName: string, recipientPhoneSuffix: string, rejectionReason: WhatsAppRecipientRejectionEnum): string {
  return `Não mandei o arquivo "${fileName}" para o contato final ${recipientPhoneSuffix}: ${WHATSAPP_RECIPIENT_REJECTION_TEXTS[rejectionReason]}.`
}

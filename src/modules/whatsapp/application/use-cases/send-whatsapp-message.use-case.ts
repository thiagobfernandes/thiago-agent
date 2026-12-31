import {formatReply} from '../format-reply.js'
import { Injectable, Logger } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { WHATSAPP_MESSAGE_RECIPIENT_REJECTION_TEXTS, WhatsAppRecipientRejectionEnum } from '../../domain/enums/whatsapp-recipient-rejection.enum.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import { SendWhatsAppMessageDTO } from '../dtos/send-whatsapp-message.dto.js'
import { WhatsAppRecipientAuthorizerService } from '../services/whatsapp-recipient-authorizer.service.js'

@Injectable()
export class SendWhatsAppMessageUseCase implements UseCasePort<SendWhatsAppMessageDTO, void> {
  private readonly logger = new Logger(SendWhatsAppMessageUseCase.name)

  constructor(
    private readonly whatsAppMessenger: WhatsAppMessengerPort,
    private readonly whatsAppRecipientAuthorizer: WhatsAppRecipientAuthorizerService,
  ) {}

  async execute(sendWhatsAppMessageDTO: SendWhatsAppMessageDTO): Promise<void> {
    if (!sendWhatsAppMessageDTO.recipientPhone) {
      await this.whatsAppMessenger.sendText(sendWhatsAppMessageDTO.chatJid, formatReply(sendWhatsAppMessageDTO.text))
      return
    }
    await this.sendToRecipient(sendWhatsAppMessageDTO, sendWhatsAppMessageDTO.recipientPhone)
  }

  // Envio a terceiro é recusado sem exceção: o solicitante só recebe o aviso do motivo.
  private async sendToRecipient(sendWhatsAppMessageDTO: SendWhatsAppMessageDTO, recipientPhone: string): Promise<void> {
    const authorization = await this.whatsAppRecipientAuthorizer.authorize(sendWhatsAppMessageDTO.chatJid, recipientPhone)
    if ('rejectionReason' in authorization) {
      await this.rejectRecipient(sendWhatsAppMessageDTO.chatJid, authorization.recipientPhoneSuffix, authorization.rejectionReason)
      return
    }
    await this.whatsAppMessenger.sendText(authorization.recipientJid, sendWhatsAppMessageDTO.text)
  }

  // No log só o motivo e o final do número: nada de número completo nem do texto da mensagem.
  private async rejectRecipient(chatJid: string, recipientPhoneSuffix: string, rejectionReason: WhatsAppRecipientRejectionEnum): Promise<void> {
    this.logger.warn({ event: LogEventEnum.WHATSAPP_MESSAGE_RECIPIENT_REJECTED, rejectionReason, recipientPhoneSuffix })
    await this.whatsAppMessenger.sendText(chatJid, buildRecipientRejectedText(recipientPhoneSuffix, rejectionReason))
  }
}

function buildRecipientRejectedText(recipientPhoneSuffix: string, rejectionReason: WhatsAppRecipientRejectionEnum): string {
  return `Não mandei a mensagem para o contato final ${recipientPhoneSuffix}: ${WHATSAPP_MESSAGE_RECIPIENT_REJECTION_TEXTS[rejectionReason]}.`
}

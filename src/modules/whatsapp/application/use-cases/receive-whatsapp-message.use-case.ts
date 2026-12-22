import { Injectable, Logger } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { ConversationActionEnum } from '../../../agents/index.js'
import { ConfirmReplySentUseCase, ConversationChannelEnum, HandleConversationMessageUseCase } from '../../../conversations/index.js'
import type { ConversationReplyDTO } from '../../../conversations/index.js'
import { RestartApplicationUseCase } from '../../../system/index.js'
import { WhatsAppAccessPolicyPort } from '../../domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import type { WhatsAppIncomingMessageType } from '../../domain/types/whatsapp-incoming-message.type.js'

const VISIBLE_PHONE_DIGITS = 4
const UNAVAILABLE_REPLY_TEXT = 'Opa, tive um problema aqui para processar sua mensagem. Pode mandar de novo daqui a pouco?'
const UNEXPECTED_RESTART_FAILURE_REASON = 'deu um erro inesperado antes de reiniciar; dá uma olhada nos logs'

@Injectable()
export class ReceiveWhatsAppMessageUseCase implements UseCasePort<WhatsAppIncomingMessageType, ConversationReplyDTO | undefined> {
  private readonly logger = new Logger(ReceiveWhatsAppMessageUseCase.name)

  constructor(
    private readonly whatsAppAccessPolicy: WhatsAppAccessPolicyPort,
    private readonly whatsAppMessenger: WhatsAppMessengerPort,
    private readonly handleConversationMessageUseCase: HandleConversationMessageUseCase,
    private readonly restartApplicationUseCase: RestartApplicationUseCase,
    private readonly confirmReplySentUseCase: ConfirmReplySentUseCase,
  ) {}

  async execute(whatsAppIncomingMessage: WhatsAppIncomingMessageType): Promise<ConversationReplyDTO | undefined> {
    if (!this.isAllowedSender(whatsAppIncomingMessage)) {
      this.logRejectedSender(whatsAppIncomingMessage)
      return undefined
    }
    const conversationReplyDTO = await this.handleConversationMessageOrNotify(whatsAppIncomingMessage)
    if (conversationReplyDTO.duplicate) return conversationReplyDTO
    await this.whatsAppMessenger.sendText(whatsAppIncomingMessage.chatJid, conversationReplyDTO.reply)
    await this.confirmReplySent(whatsAppIncomingMessage.chatJid, conversationReplyDTO)
    await this.restartWhenRequested(whatsAppIncomingMessage.chatJid, conversationReplyDTO)
    return conversationReplyDTO
  }

  // Sem resposta o solicitante fica no vácuo: avisa de forma genérica e relança para o erro ser registrado.
  private async handleConversationMessageOrNotify(whatsAppIncomingMessage: WhatsAppIncomingMessageType): Promise<ConversationReplyDTO> {
    try {
      return await this.handleConversationMessageUseCase.execute({
        channel: ConversationChannelEnum.WHATSAPP,
        requesterId: whatsAppIncomingMessage.chatJid,
        text: whatsAppIncomingMessage.text,
        eventId: whatsAppIncomingMessage.messageId,
        sentAt: whatsAppIncomingMessage.sentAt,
        ...(whatsAppIncomingMessage.senderPhone &&
        this.whatsAppAccessPolicy.isOwner(whatsAppIncomingMessage.senderPhone) &&
        /^\d+@(?:s\.whatsapp\.net|lid)$/.test(whatsAppIncomingMessage.chatJid)
          ? { ownerMessageId: whatsAppIncomingMessage.messageId }
          : {}),
      })
    } catch (error) {
      await this.whatsAppMessenger.sendText(whatsAppIncomingMessage.chatJid, UNAVAILABLE_REPLY_TEXT)
      throw error
    }
  }

  // Sem a confirmação, uma reentrega reenviaria a resposta (nunca decide de novo). Falhar aqui não desfaz o envio.
  private async confirmReplySent(chatJid: string, conversationReplyDTO: ConversationReplyDTO): Promise<void> {
    if (!conversationReplyDTO.eventId) return
    try {
      await this.confirmReplySentUseCase.execute({ channel: ConversationChannelEnum.WHATSAPP, requesterId: chatJid, eventId: conversationReplyDTO.eventId })
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.CONVERSATION_REPLY_CONFIRMATION_FAILED, error })
    }
  }

  // Roda depois da resposta: com o build ok o processo para em seguida, e o solicitante já foi avisado.
  private async restartWhenRequested(chatJid: string, conversationReplyDTO: ConversationReplyDTO): Promise<void> {
    if (conversationReplyDTO.action !== ConversationActionEnum.RESTART) return
    try {
      const applicationRestartOutputDTO = await this.restartApplicationUseCase.execute()
      if (applicationRestartOutputDTO.restartScheduled) return
      await this.sendRestartFailure(chatJid, applicationRestartOutputDTO.failureReason)
    } catch (error) {
      this.logger.error({ event: LogEventEnum.APPLICATION_RESTART_FAILED, error })
      await this.sendRestartFailure(chatJid, UNEXPECTED_RESTART_FAILURE_REASON)
    }
  }

  private async sendRestartFailure(chatJid: string, failureReason?: string): Promise<void> {
    await this.whatsAppMessenger.sendText(chatJid, buildRestartFailureText(failureReason))
  }

  // Sem número resolvido (LID sem mapeamento) não há como checar a allowlist: rejeita.
  private isAllowedSender(whatsAppIncomingMessage: WhatsAppIncomingMessageType): boolean {
    if (!whatsAppIncomingMessage.senderPhone) return false
    return this.whatsAppAccessPolicy.isAllowedSender(whatsAppIncomingMessage.senderPhone)
  }

  // Só os últimos dígitos: o suficiente para conferir a allowlist sem gravar o número inteiro no log.
  private logRejectedSender(whatsAppIncomingMessage: WhatsAppIncomingMessageType): void {
    this.logger.warn({
      event: LogEventEnum.WHATSAPP_SENDER_REJECTED,
      senderPhoneSuffix: whatsAppIncomingMessage.senderPhone?.slice(-VISIBLE_PHONE_DIGITS),
      senderResolved: Boolean(whatsAppIncomingMessage.senderPhone),
    })
  }
}

function buildRestartFailureText(failureReason?: string): string {
  return `Não rolou reiniciar: o build falhou ou o restart foi recusado, então continuo na versão atual. Final do erro:\n${failureReason || '(sem detalhes)'}`
}

import { Injectable, Logger } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { ConversationActionEnum } from '../../../agents/index.js'
import { ConfirmReplySentUseCase, ConversationChannelEnum, HandleConversationMessageUseCase } from '../../../conversations/index.js'
import type { ConversationReplyDTO } from '../../../conversations/index.js'
import { RestartApplicationUseCase } from '../../../system/index.js'
import { AudioTranscriptionException, TranscribeAudioUseCase } from '../../../transcription/index.js'
import { WhatsAppAccessPolicyPort } from '../../domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import type { WhatsAppIncomingAudioType, WhatsAppIncomingMessageType } from '../../domain/types/whatsapp-incoming-message.type.js'

const VISIBLE_PHONE_DIGITS = 4
const UNAVAILABLE_REPLY_TEXT = 'Opa, tive um problema aqui para processar sua mensagem. Pode mandar de novo daqui a pouco?'
const PROCESSING_NOTICE_DELAY_MS = 20_000
const PROCESSING_NOTICE_TEXT = 'Recebi! Tô trabalhando nisso e pode levar alguns minutos. Não precisa mandar de novo, te respondo aqui.'
const AUDIO_NOT_TRANSCRIBED_TEXT = 'Não consegui transcrever seu áudio. Pode mandar de novo ou escrever em texto?'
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
    private readonly transcribeAudioUseCase: TranscribeAudioUseCase,
  ) {}

  async execute(whatsAppIncomingMessage: WhatsAppIncomingMessageType): Promise<ConversationReplyDTO | undefined> {
    if (!this.isAllowedSender(whatsAppIncomingMessage)) {
      this.logRejectedSender(whatsAppIncomingMessage)
      return undefined
    }
    const text = whatsAppIncomingMessage.audio
      ? await this.transcribeOrNotify(whatsAppIncomingMessage.chatJid, whatsAppIncomingMessage.audio)
      : whatsAppIncomingMessage.text
    if (!text) return undefined
    const conversationReplyDTO = await this.handleConversationMessageOrNotify(whatsAppIncomingMessage, text)
    if (conversationReplyDTO.duplicate) return conversationReplyDTO
    await this.whatsAppMessenger.sendText(whatsAppIncomingMessage.chatJid, conversationReplyDTO.reply)
    await this.confirmReplySent(whatsAppIncomingMessage.chatJid, conversationReplyDTO)
    await this.restartWhenRequested(whatsAppIncomingMessage.chatJid, conversationReplyDTO)
    return conversationReplyDTO
  }

  // O texto transcrito segue como mensagem digitada; nem ele nem o áudio vão para o log.
  private async transcribeOrNotify(chatJid: string, whatsAppIncomingAudio: WhatsAppIncomingAudioType): Promise<string | undefined> {
    try {
      const audio = await whatsAppIncomingAudio.download()
      const audioTranscriptionOutputDTO = await this.transcribeAudioUseCase.execute({ audio, mimetype: whatsAppIncomingAudio.mimetype })
      return audioTranscriptionOutputDTO.text
    } catch (error) {
      // Falha de transcrição já foi registrada pelo TranscribeAudioUseCase; aqui só o download.
      if (!(error instanceof AudioTranscriptionException)) {
        this.logger.warn({ event: LogEventEnum.AUDIO_TRANSCRIPTION_FAILED, reason: 'download_failed', errorName: (error as Error)?.name })
      }
      await this.whatsAppMessenger.sendText(chatJid, AUDIO_NOT_TRANSCRIBED_TEXT)
      return undefined
    }
  }

  // Sem resposta o solicitante fica no vácuo: avisa de forma genérica e relança para o erro ser registrado.
  private async handleConversationMessageOrNotify(whatsAppIncomingMessage: WhatsAppIncomingMessageType, text: string): Promise<ConversationReplyDTO> {
    const processingNotice = setTimeout(() => void this.sendProcessingNotice(whatsAppIncomingMessage.chatJid), PROCESSING_NOTICE_DELAY_MS)
    try {
      return await this.handleConversationMessageUseCase.execute({
        channel: ConversationChannelEnum.WHATSAPP,
        requesterId: whatsAppIncomingMessage.chatJid,
        text,
        eventId: whatsAppIncomingMessage.messageId,
        sentAt: whatsAppIncomingMessage.sentAt,
        quotedText: whatsAppIncomingMessage.quotedText,
        ...(whatsAppIncomingMessage.senderPhone &&
        this.whatsAppAccessPolicy.isOwner(whatsAppIncomingMessage.senderPhone) &&
        /^\d+@(?:s\.whatsapp\.net|lid)$/.test(whatsAppIncomingMessage.chatJid)
          ? { ownerMessageId: whatsAppIncomingMessage.messageId }
          : {}),
      })
    } catch (error) {
      await this.whatsAppMessenger.sendText(whatsAppIncomingMessage.chatJid, UNAVAILABLE_REPLY_TEXT)
      throw error
    } finally {
      clearTimeout(processingNotice)
    }
  }

  // Planejar leva minutos: sem aviso, parece travado e o solicitante reenvia. É só cortesia, então falhar não afeta a resposta.
  private async sendProcessingNotice(chatJid: string): Promise<void> {
    try {
      await this.whatsAppMessenger.sendText(chatJid, PROCESSING_NOTICE_TEXT)
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.WHATSAPP_PROCESSING_NOTICE_FAILED, error })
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

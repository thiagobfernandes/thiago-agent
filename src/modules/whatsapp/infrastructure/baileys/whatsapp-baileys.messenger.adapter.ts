import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common'
import {
  DisconnectReason,
  downloadMediaMessage,
  isLidUser,
  isPnUser,
  makeCacheableSignalKeyStore,
  makeWASocket,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys'
import type { BaileysEventMap, ConnectionState, WAMessage, WASocket } from '@whiskeysockets/baileys'
import qrcodeTerminal from 'qrcode-terminal'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import type { WhatsAppContactType } from '../../domain/types/whatsapp-contact.type.js'
import type { WhatsAppIncomingMessageType } from '../../domain/types/whatsapp-incoming-message.type.js'
import { WhatsAppEnvironmentSchema } from '../whatsapp-environment.schema.js'
import { BaileysSilentLogger } from './baileys-silent.logger.js'
import { WhatsAppBaileysMessageMapper } from './whatsapp-baileys-message.mapper.js'
import { buildFileMessage, resolveFileType, WhatsAppFileKindEnum } from './whatsapp-file-message.builder.js'
import { WHATSAPP_DOCUMENT_REJECTION_TEXTS, extractAllowedDirs, findDocumentRejection } from './whatsapp-document-path.validator.js'
import type { WhatsAppDocumentRejectionEnum } from './whatsapp-document-path.validator.js'

export type WhatsAppIncomingMessageHandlerType = (whatsAppIncomingMessage: WhatsAppIncomingMessageType) => Promise<void>
export type WhatsAppContactSeenHandlerType = (whatsAppContact: WhatsAppContactType) => Promise<void>
export type WhatsAppConnectionOpenedHandlerType = () => Promise<void>

const NEW_MESSAGES_UPSERT_TYPE = 'notify'

@Injectable()
export class WhatsAppBaileysMessengerAdapter extends WhatsAppMessengerPort implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(WhatsAppBaileysMessengerAdapter.name)
  private readonly environment = createEnvironment(WhatsAppEnvironmentSchema)
  private readonly incomingMessageHandlers: WhatsAppIncomingMessageHandlerType[] = []
  private readonly contactSeenHandlers: WhatsAppContactSeenHandlerType[] = []
  private readonly connectionOpenedHandlers: WhatsAppConnectionOpenedHandlerType[] = []
  private socket?: WASocket

  async onApplicationBootstrap(): Promise<void> {
    if (!this.environment.WHATSAPP_ENABLED) return
    this.socket = await this.buildSocket()
    // Sem await: até o QR ser lido a conexão fica pendente e não pode travar a subida da aplicação.
    void this.socket.connect().catch((error: unknown) => this.logger.error({ event: LogEventEnum.WHATSAPP_CONNECTION_CLOSED, error }))
  }

  async onApplicationShutdown(): Promise<void> {
    await this.socket?.disconnect()
  }

  onIncomingMessage(incomingMessageHandler: WhatsAppIncomingMessageHandlerType): void {
    this.incomingMessageHandlers.push(incomingMessageHandler)
  }

  onContactSeen(contactSeenHandler: WhatsAppContactSeenHandlerType): void {
    this.contactSeenHandlers.push(contactSeenHandler)
  }

  onConnectionOpened(connectionOpenedHandler: WhatsAppConnectionOpenedHandlerType): void {
    this.connectionOpenedHandlers.push(connectionOpenedHandler)
  }

  // O WhatsApp devolve o JID canônico do número (ex: com ou sem o nono dígito); sem conta no WhatsApp não há JID.
  async resolveChatJid(phone: string): Promise<string | undefined> {
    const onWhatsAppResults = await this.getOpenSocketOrFail().onWhatsApp(phone)
    return onWhatsAppResults?.find((onWhatsAppResult) => onWhatsAppResult.exists)?.jid
  }

  // Com JID de número o telefone sai do próprio JID; com LID só o mapeamento LID → número do socket sabe qual é.
  async resolvePhone(chatJid: string): Promise<string | undefined> {
    if (isPnUser(chatJid)) return WhatsAppBaileysMessageMapper.extractPhone(chatJid)
    if (!isLidUser(chatJid)) return undefined
    const phoneJid = await this.socket?.signalRepository.lidMapping.getPNForLID(chatJid)
    return phoneJid ? WhatsAppBaileysMessageMapper.extractPhone(phoneJid) : undefined
  }

  async resolveConversationJid(phone: string): Promise<string | undefined> {
    const phoneJid = await this.resolveChatJid(phone)
    if (!phoneJid) return undefined
    return (await this.socket?.signalRepository.lidMapping.getLIDForPN(phoneJid)) ?? phoneJid
  }

  async sendText(chatJid: string, text: string): Promise<void> {
    await this.getOpenSocketOrFail().sendMessage(chatJid, { text })
  }

  // Arquivo inválido vira aviso em texto para o solicitante, sem exceção: os demais envios seguem normalmente.
  // O tipo sai da extensão: imagem, vídeo e áudio vão como mídia; o resto, como arquivo.
  // Num envio a outro contato o aviso vai para rejectionNoticeChatJid (o solicitante), nunca para o terceiro.
  async sendDocument(chatJid: string, filePath: string, fileName: string, caption?: string, rejectionNoticeChatJid?: string): Promise<void> {
    const whatsAppDocumentCheck = await findDocumentRejection(filePath, extractAllowedDirs(this.environment.WHATSAPP_DOCUMENT_ALLOWED_DIRS))
    if ('rejectionReason' in whatsAppDocumentCheck) {
      await this.sendDocumentRejection(rejectionNoticeChatJid ?? chatJid, fileName, whatsAppDocumentCheck.rejectionReason)
      return
    }
    await this.getOpenSocketOrFail().sendMessage(chatJid, buildFileMessage(whatsAppDocumentCheck.realFilePath, fileName, caption))
    await this.sendAudioCaption(chatJid, whatsAppDocumentCheck.realFilePath, caption)
  }

  private async sendAudioCaption(chatJid: string, realFilePath: string, caption?: string): Promise<void> {
    if (!caption || resolveFileType(realFilePath).kind !== WhatsAppFileKindEnum.AUDIO) return
    await this.sendText(chatJid, caption)
  }

  // autoConnect false: o próprio socket reconecta seguindo o defaultReconnectPolicy do Baileys
  // (515 após o pareamento reconecta na hora; logout, conexão substituída e QR expirado param).
  private async buildSocket(): Promise<WASocket> {
    const { state, saveCreds } = await useMultiFileAuthState(this.environment.WHATSAPP_AUTH_PATH)
    const socket = makeWASocket({
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, BaileysSilentLogger) },
      logger: BaileysSilentLogger,
      autoConnect: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
    })
    socket.ev.on('creds.update', saveCreds)
    socket.ev.on('connection.update', (connectionState) => this.handleConnectionUpdate(connectionState))
    socket.ev.on('messages.upsert', (messagesUpsert) => void this.handleMessagesUpsert(messagesUpsert))
    return socket
  }

  private handleConnectionUpdate(connectionState: Partial<ConnectionState>): void {
    if (connectionState.qr) this.showQrCode(connectionState.qr)
    if (connectionState.connection === 'open') {
      this.logger.log({ event: LogEventEnum.WHATSAPP_CONNECTION_OPENED, message: 'whatsapp connected' })
      void this.notifyConnectionOpened()
    }
    if (connectionState.connection === 'close') this.logConnectionClosed(connectionState)
  }

  // Um handler com problema não pode derrubar o tratamento da conexão nem impedir os próximos.
  private async notifyConnectionOpened(): Promise<void> {
    for (const connectionOpenedHandler of this.connectionOpenedHandlers) {
      try {
        await connectionOpenedHandler()
      } catch (error) {
        this.logger.error({ event: LogEventEnum.WHATSAPP_CONNECTION_HANDLER_FAILED, error })
      }
    }
  }

  private showQrCode(qrCode: string): void {
    this.logger.log({ event: LogEventEnum.WHATSAPP_QR_RECEIVED, message: 'scan the QR code below in WhatsApp > Linked devices' })
    qrcodeTerminal.generate(qrCode, { small: true })
  }

  private logConnectionClosed(connectionState: Partial<ConnectionState>): void {
    const statusCode = extractStatusCode(connectionState.lastDisconnect?.error)
    if (statusCode === DisconnectReason.loggedOut) {
      this.logger.error({
        event: LogEventEnum.WHATSAPP_CONNECTION_CLOSED,
        statusCode,
        message: `logged out: delete ${this.environment.WHATSAPP_AUTH_PATH} and restart to scan a new QR code`,
      })
      return
    }
    this.logger.warn({ event: LogEventEnum.WHATSAPP_CONNECTION_CLOSED, statusCode })
  }

  private async handleMessagesUpsert(messagesUpsert: BaileysEventMap['messages.upsert']): Promise<void> {
    if (messagesUpsert.type !== NEW_MESSAGES_UPSERT_TYPE) return
    for (const waMessage of messagesUpsert.messages) {
      await this.dispatchIncomingMessageSafely(waMessage)
    }
  }

  // Uma mensagem com problema não pode derrubar o listener nem impedir as próximas.
  private async dispatchIncomingMessageSafely(waMessage: WAMessage): Promise<void> {
    try {
      if (!WhatsAppBaileysMessageMapper.isProcessableMessage(waMessage)) return
      const senderPhone = await this.resolveSenderPhone(waMessage)
      await this.notifyContactSeen(waMessage, senderPhone)
      const whatsAppIncomingMessage = this.mapIncomingMessage(waMessage, senderPhone)
      if (!whatsAppIncomingMessage) return
      for (const incomingMessageHandler of this.incomingMessageHandlers) {
        await incomingMessageHandler(whatsAppIncomingMessage)
      }
    } catch (error) {
      this.logger.error({ event: LogEventEnum.WHATSAPP_MESSAGE_FAILED, error })
    }
  }

  // Antes do filtro de texto: quem manda só áudio ou foto também é contato. Falha aqui não impede a resposta.
  private async notifyContactSeen(waMessage: WAMessage, phone?: string): Promise<void> {
    if (!phone) {
      this.logger.warn({ event: LogEventEnum.WHATSAPP_CONTACT_PHONE_UNKNOWN })
      return
    }
    try {
      for (const contactSeenHandler of this.contactSeenHandlers) {
        await contactSeenHandler({ phone, name: waMessage.pushName ?? undefined })
      }
    } catch (error) {
      this.logger.error({ event: LogEventEnum.WHATSAPP_CONTACT_SAVE_FAILED, error })
    }
  }

  // Texto, áudio ou documento; o resto (imagem, figurinha...) não é entregue.
  private mapIncomingMessage(waMessage: WAMessage, senderPhone?: string): WhatsAppIncomingMessageType | undefined {
    const whatsAppBaileysDocument = WhatsAppBaileysMessageMapper.extractDocument(waMessage)
    const text = whatsAppBaileysDocument ? whatsAppBaileysDocument.caption : WhatsAppBaileysMessageMapper.extractText(waMessage)
    const whatsAppBaileysAudio = text ? undefined : WhatsAppBaileysMessageMapper.extractAudio(waMessage)
    if (!text && !whatsAppBaileysAudio && !whatsAppBaileysDocument) return undefined
    const quotedText = WhatsAppBaileysMessageMapper.extractQuotedText(waMessage)
    return {
      messageId: waMessage.key.id as string,
      chatJid: waMessage.key.remoteJid as string,
      senderPhone,
      ...(text ? { text } : {}),
      ...(whatsAppBaileysAudio
        ? { audio: { ...whatsAppBaileysAudio, download: () => this.downloadAudio(waMessage, whatsAppBaileysAudio.declaredBytes) } }
        : {}),
      ...(whatsAppBaileysDocument
        ? {
            document: {
              fileName: whatsAppBaileysDocument.fileName,
              declaredBytes: whatsAppBaileysDocument.declaredBytes,
              download: () => this.downloadMedia(waMessage),
            },
          }
        : {}),
      ...(quotedText ? { quotedText } : {}),
      sentAt: WhatsAppBaileysMessageMapper.extractSentAt(waMessage),
    }
  }

  private async resolveSenderPhone(waMessage: WAMessage): Promise<string | undefined> {
    const phoneJid =
      WhatsAppBaileysMessageMapper.findPhoneJid(waMessage.key) ??
      (await this.socket?.signalRepository.lidMapping.getPNForLID(waMessage.key.remoteJid as string))
    return phoneJid ? WhatsAppBaileysMessageMapper.extractPhone(phoneJid) : undefined
  }

  // Só o motivo vai para o log: o caminho do arquivo pode expor a estrutura de pastas da máquina.
  private async sendDocumentRejection(chatJid: string, fileName: string, rejectionReason: WhatsAppDocumentRejectionEnum): Promise<void> {
    this.logger.warn({ event: LogEventEnum.WHATSAPP_DOCUMENT_REJECTED, rejectionReason })
    await this.sendText(chatJid, buildDocumentRejectedText(fileName, rejectionReason))
  }

  // Baixa e decifra em memória: nada vai para o disco nesta etapa. O Baileys resolve ephemeralMessage sozinho.
  // O signal encerra um download travado; a rejeição vira o aviso de áudio não transcrito.
  private async downloadAudio(waMessage: WAMessage, declaredBytes?: number): Promise<Buffer> {
    if (declaredBytes && declaredBytes > this.environment.WHATSAPP_AUDIO_MAX_BYTES) {
      throw new DomainException('download-whatsapp-audio', 'audio too large', 'declared audio size is above the limit', ExceptionStatusEnum.BAD_REQUEST)
    }
    return this.downloadMedia(waMessage)
  }

  // O mesmo tempo limite vale para documento.
  private async downloadMedia(waMessage: WAMessage): Promise<Buffer> {
    return downloadMediaMessage(waMessage, 'buffer', { options: { signal: AbortSignal.timeout(this.environment.WHATSAPP_AUDIO_DOWNLOAD_TIMEOUT_MS) } })
  }

  private getOpenSocketOrFail(): WASocket {
    if (!this.socket || this.socket.getStatus() !== 'open') {
      throw new DomainException('send-whatsapp-message', 'whatsapp unavailable', 'whatsapp connection is not open', ExceptionStatusEnum.INTERNAL)
    }
    return this.socket
  }
}

function buildDocumentRejectedText(fileName: string, rejectionReason: WhatsAppDocumentRejectionEnum): string {
  return `Não consegui te mandar o arquivo "${fileName}": ${WHATSAPP_DOCUMENT_REJECTION_TEXTS[rejectionReason]}.`
}

// O Baileys encerra a conexão com um Boom: o status HTTP fica em output.statusCode.
function extractStatusCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('output' in error)) return undefined
  const output = (error as { output?: { statusCode?: unknown } }).output
  return typeof output?.statusCode === 'number' ? output.statusCode : undefined
}

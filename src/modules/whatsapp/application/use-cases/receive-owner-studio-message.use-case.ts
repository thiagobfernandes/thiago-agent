import { randomUUID } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import type { OwnerStudioMessageOutputDTO, ReceiveOwnerStudioMessageDTO } from '../dtos/receive-owner-studio-message.dto.js'
import { ReceiveWhatsAppMessageUseCase } from './receive-whatsapp-message.use-case.js'
import { ResolveOwnerChatUseCase } from './resolve-owner-chat.use-case.js'

const STUDIO_MESSAGE_PREFIX = 'studio-'

// A mensagem do Studio entra como se o dono tivesse escrito no WhatsApp: mesmo caminho, mesmas checagens, mesma conversa,
// e a resposta também chega no WhatsApp. Roda em segundo plano porque o James pode levar minutos; o Studio acompanha pelo histórico.
@Injectable()
export class ReceiveOwnerStudioMessageUseCase implements UseCasePort<ReceiveOwnerStudioMessageDTO, OwnerStudioMessageOutputDTO> {
  private readonly logger = new Logger(ReceiveOwnerStudioMessageUseCase.name)

  constructor(
    private readonly resolveOwnerChatUseCase: ResolveOwnerChatUseCase,
    private readonly receiveWhatsAppMessageUseCase: ReceiveWhatsAppMessageUseCase,
  ) {}

  async execute({ text, clientId }: ReceiveOwnerStudioMessageDTO): Promise<OwnerStudioMessageOutputDTO> {
    const { ownerPhone, chatJid } = await this.resolveOwnerChatUseCase.execute()
    const messageId = STUDIO_MESSAGE_PREFIX + (clientId ?? randomUUID())
    void this.deliverSafely({ messageId, chatJid, senderPhone: ownerPhone, text, sentAt: new Date() })
    return { messageId }
  }

  // O ReceiveWhatsAppMessageUseCase já avisa o dono no WhatsApp quando falha; aqui só registra.
  private async deliverSafely(whatsAppIncomingMessage: Parameters<ReceiveWhatsAppMessageUseCase['execute']>[0]): Promise<void> {
    try {
      await this.receiveWhatsAppMessageUseCase.execute(whatsAppIncomingMessage)
    } catch (error) {
      this.logger.error({ event: LogEventEnum.STUDIO_OWNER_MESSAGE_FAILED, error })
    }
  }
}

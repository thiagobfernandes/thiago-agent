import { Injectable, OnModuleInit } from '@nestjs/common'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { ReceiveWhatsAppMessageUseCase } from '../../application/use-cases/receive-whatsapp-message.use-case.js'
import type { WhatsAppIncomingMessageType } from '../../domain/types/whatsapp-incoming-message.type.js'
import { WhatsAppBaileysMessengerAdapter } from './whatsapp-baileys.messenger.adapter.js'

@Injectable()
export class WhatsAppBaileysMessageListener implements OnModuleInit {
  constructor(
    private readonly whatsAppBaileysMessengerAdapter: WhatsAppBaileysMessengerAdapter,
    private readonly receiveWhatsAppMessageUseCase: ReceiveWhatsAppMessageUseCase,
  ) {}

  onModuleInit(): void {
    this.whatsAppBaileysMessengerAdapter.onIncomingMessage((whatsAppIncomingMessage) => this.receiveMessage(whatsAppIncomingMessage))
  }

  private async receiveMessage(whatsAppIncomingMessage: WhatsAppIncomingMessageType): Promise<void> {
    await CorrelationContext.run({ requestId: whatsAppIncomingMessage.messageId }, () => this.receiveWhatsAppMessageUseCase.execute(whatsAppIncomingMessage))
  }
}

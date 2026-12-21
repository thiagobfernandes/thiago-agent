import { Injectable, OnModuleInit } from '@nestjs/common'
import { RegisterContactUseCase } from '../../../contacts/index.js'
import { WhatsAppBaileysMessengerAdapter } from './whatsapp-baileys.messenger.adapter.js'

@Injectable()
export class WhatsAppBaileysContactListener implements OnModuleInit {
  constructor(
    private readonly whatsAppBaileysMessengerAdapter: WhatsAppBaileysMessengerAdapter,
    private readonly registerContactUseCase: RegisterContactUseCase,
  ) {}

  onModuleInit(): void {
    this.whatsAppBaileysMessengerAdapter.onContactSeen((whatsAppContact) => this.registerContactUseCase.execute(whatsAppContact))
  }
}

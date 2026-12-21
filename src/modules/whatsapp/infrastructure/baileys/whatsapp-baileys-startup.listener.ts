import { Injectable, OnModuleInit } from '@nestjs/common'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { SendStartupAnnouncementUseCase } from '../../application/use-cases/send-startup-announcement.use-case.js'
import { WhatsAppEnvironmentSchema } from '../whatsapp-environment.schema.js'
import { WhatsAppBaileysMessengerAdapter } from './whatsapp-baileys.messenger.adapter.js'

@Injectable()
export class WhatsAppBaileysStartupListener implements OnModuleInit {
  private readonly environment = createEnvironment(WhatsAppEnvironmentSchema)
  private startupAnnounced = false

  constructor(
    private readonly whatsAppBaileysMessengerAdapter: WhatsAppBaileysMessengerAdapter,
    private readonly sendStartupAnnouncementUseCase: SendStartupAnnouncementUseCase,
  ) {}

  onModuleInit(): void {
    this.whatsAppBaileysMessengerAdapter.onConnectionOpened(() => this.announceStartupOnce())
  }

  // Uma vez por processo: reconexões do Baileys não reenviam; um restart (processo novo) envia de novo.
  private async announceStartupOnce(): Promise<void> {
    if (this.startupAnnounced || !this.environment.WHATSAPP_STARTUP_NOTIFY_PHONE) return
    this.startupAnnounced = true
    await this.sendStartupAnnouncementUseCase.execute(this.environment.WHATSAPP_STARTUP_NOTIFY_PHONE)
  }
}

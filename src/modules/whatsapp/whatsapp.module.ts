import { Module } from '@nestjs/common'
import { ContactsModule } from '../contacts/index.js'
import { ConversationsModule } from '../conversations/index.js'
import { DevSessionsModule } from '../dev-sessions/index.js'
import { DocumentsModule } from '../documents/index.js'
import { SystemModule } from '../system/index.js'
import { TranscriptionModule } from '../transcription/index.js'
import { WhatsAppRecipientAuthorizerService } from './application/services/whatsapp-recipient-authorizer.service.js'
import { ReceiveOwnerStudioMessageUseCase } from './application/use-cases/receive-owner-studio-message.use-case.js'
import { ReceiveWhatsAppMessageUseCase } from './application/use-cases/receive-whatsapp-message.use-case.js'
import { ResolveOwnerChatUseCase } from './application/use-cases/resolve-owner-chat.use-case.js'
import { SendWhatsAppDocumentUseCase } from './application/use-cases/send-whatsapp-document.use-case.js'
import { SendStartupAnnouncementUseCase } from './application/use-cases/send-startup-announcement.use-case.js'
import { SendWhatsAppMessageUseCase } from './application/use-cases/send-whatsapp-message.use-case.js'
import { WhatsAppAccessPolicyPort } from './domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppMessengerPort } from './domain/ports/whatsapp-messenger.port.js'
import { WhatsAppBaileysContactListener } from './infrastructure/baileys/whatsapp-baileys-contact.listener.js'
import { WhatsAppBaileysMessageListener } from './infrastructure/baileys/whatsapp-baileys-message.listener.js'
import { WhatsAppBaileysStartupListener } from './infrastructure/baileys/whatsapp-baileys-startup.listener.js'
import { WhatsAppBaileysMessengerAdapter } from './infrastructure/baileys/whatsapp-baileys.messenger.adapter.js'
import { WhatsAppEnvironmentAccessPolicyAdapter } from './infrastructure/whatsapp-environment.access-policy.adapter.js'

@Module({
  imports: [ContactsModule, ConversationsModule, DevSessionsModule, DocumentsModule, SystemModule, TranscriptionModule],
  providers: [
    ReceiveWhatsAppMessageUseCase,
    ReceiveOwnerStudioMessageUseCase,
    ResolveOwnerChatUseCase,
    SendWhatsAppMessageUseCase,
    SendWhatsAppDocumentUseCase,
    SendStartupAnnouncementUseCase,
    WhatsAppRecipientAuthorizerService,
    WhatsAppBaileysMessengerAdapter,
    WhatsAppBaileysContactListener,
    WhatsAppBaileysMessageListener,
    WhatsAppBaileysStartupListener,
    { provide: WhatsAppMessengerPort, useExisting: WhatsAppBaileysMessengerAdapter },
    { provide: WhatsAppAccessPolicyPort, useClass: WhatsAppEnvironmentAccessPolicyAdapter },
  ],
  exports: [SendWhatsAppMessageUseCase, SendWhatsAppDocumentUseCase, ReceiveOwnerStudioMessageUseCase, ResolveOwnerChatUseCase],
})
export class WhatsAppModule {}

import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { WhatsAppAccessPolicyPort } from '../../domain/ports/whatsapp-access-policy.port.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import type { OwnerChatOutputDTO } from '../dtos/owner-chat-output.dto.js'

// A conversa do dono é guardada pelo JID do chat (o LID, quando o WhatsApp já o mapeou): o Studio usa a mesma, para o histórico ser um só.
@Injectable()
export class ResolveOwnerChatUseCase implements UseCasePort<void, OwnerChatOutputDTO> {
  constructor(
    private readonly whatsAppAccessPolicy: WhatsAppAccessPolicyPort,
    private readonly whatsAppMessenger: WhatsAppMessengerPort,
  ) {}

  async execute(): Promise<OwnerChatOutputDTO> {
    const ownerPhone = this.findOwnerPhoneOrFail()
    const chatJid = await this.whatsAppMessenger.resolveConversationJid(ownerPhone)
    if (!chatJid)
      throw new DomainException('resolve-owner-chat', 'owner chat unavailable', 'whatsapp could not resolve the owner chat', ExceptionStatusEnum.INTERNAL)
    return { ownerPhone, chatJid }
  }

  private findOwnerPhoneOrFail(): string {
    const ownerPhone = this.whatsAppAccessPolicy.findOwnerPhone()
    if (!ownerPhone) throw new DomainException('resolve-owner-chat', 'owner not configured', 'WHATSAPP_OWNER_PHONE is empty', ExceptionStatusEnum.UNPROCESSABLE)
    return ownerPhone
  }
}

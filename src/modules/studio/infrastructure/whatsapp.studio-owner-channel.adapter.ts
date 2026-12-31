import { Injectable } from '@nestjs/common'
import { ReceiveOwnerStudioMessageUseCase, ResolveOwnerChatUseCase } from '../../whatsapp/index.js'
import { StudioOwnerChannelPort } from '../domain/ports/studio-owner-channel.port.js'

@Injectable()
export class WhatsAppStudioOwnerChannelAdapter extends StudioOwnerChannelPort {
  constructor(
    private readonly resolveOwnerChatUseCase: ResolveOwnerChatUseCase,
    private readonly receiveOwnerStudioMessageUseCase: ReceiveOwnerStudioMessageUseCase,
  ) {
    super()
  }

  async findOwnerChatId(): Promise<string> {
    return (await this.resolveOwnerChatUseCase.execute()).chatJid
  }

  async sendOwnerMessage(text: string): Promise<string> {
    return (await this.receiveOwnerStudioMessageUseCase.execute({ text })).messageId
  }
}

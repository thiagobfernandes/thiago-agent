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

  private recent?: { id: string; until: number }
  cachedOwnerChatId() {
    return this.recent && this.recent.until > Date.now() ? this.recent.id : undefined
  }
  async findOwnerChatId(): Promise<string> {
    const cached = this.cachedOwnerChatId()
    if (cached) return cached
    const id = (await this.resolveOwnerChatUseCase.execute()).chatJid
    this.recent = { id, until: Date.now() + 60000 }
    return id
  }

  async sendOwnerMessage(text: string, clientId?: string): Promise<string> {
    return (await this.receiveOwnerStudioMessageUseCase.execute({ text, clientId })).messageId
  }
}

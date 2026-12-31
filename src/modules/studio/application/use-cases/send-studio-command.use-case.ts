import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { StudioOwnerChannelPort } from '../../domain/ports/studio-owner-channel.port.js'
import { buildStudioCommandText } from '../builders/studio-command.builder.js'
import type { StudioCommandType } from '../builders/studio-command.builder.js'

export type StudioCommandOutputDTO = {
  messageId: string
  text: string
}

// O Studio não decide nada: o comando entra na conversa do dono e segue o mesmo caminho do WhatsApp.
@Injectable()
export class SendStudioCommandUseCase implements UseCasePort<StudioCommandType, StudioCommandOutputDTO> {
  constructor(private readonly studioOwnerChannel: StudioOwnerChannelPort) {}

  async execute(studioCommand: StudioCommandType): Promise<StudioCommandOutputDTO> {
    const text = buildStudioCommandText(studioCommand)
    const messageId = studioCommand.clientId
      ? await this.studioOwnerChannel.sendOwnerMessage(text, studioCommand.clientId)
      : await this.studioOwnerChannel.sendOwnerMessage(text)
    return { messageId, text }
  }
}

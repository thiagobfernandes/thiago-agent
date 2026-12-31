import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { StudioOwnerChannelPort } from '../../domain/ports/studio-owner-channel.port.js'
import { StudioReadRepositoryPort } from '../../domain/ports/studio-read.repository.port.js'
import type { StudioMessageType } from '../../domain/types/studio.type.js'

export type FindStudioConversationDTO = {
  before?: string
  since?: string
  after?: Date
  limit: number
}

@Injectable()
export class FindStudioConversationUseCase implements UseCasePort<FindStudioConversationDTO, StudioMessageType[]> {
  constructor(
    private readonly studioReadRepository: StudioReadRepositoryPort,
    private readonly studioOwnerChannel: StudioOwnerChannelPort,
  ) {}

  async execute({ after, limit, before, since }: FindStudioConversationDTO): Promise<StudioMessageType[]> {
    const ownerChatId = await this.studioOwnerChannel.findOwnerChatId()
    return this.studioReadRepository.findMessages(ownerChatId, after, limit, before, since)
  }
}

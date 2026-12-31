import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { StudioReadRepositoryPort } from '../../domain/ports/studio-read.repository.port.js'
import type { StudioInboxType } from '../../domain/types/studio.type.js'

@Injectable()
export class FindStudioInboxUseCase implements UseCasePort<void, StudioInboxType> {
  constructor(private readonly studioReadRepository: StudioReadRepositoryPort) {}

  async execute(): Promise<StudioInboxType> {
    return this.studioReadRepository.findInbox()
  }
}

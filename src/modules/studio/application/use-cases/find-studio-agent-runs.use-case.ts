import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { StudioReadRepositoryPort } from '../../domain/ports/studio-read.repository.port.js'
import type { StudioAgentRunFilterType, StudioAgentRunType } from '../../domain/types/studio.type.js'

@Injectable()
export class FindStudioAgentRunsUseCase implements UseCasePort<StudioAgentRunFilterType, StudioAgentRunType[]> {
  constructor(private readonly studioReadRepository: StudioReadRepositoryPort) {}

  async execute(studioAgentRunFilter: StudioAgentRunFilterType): Promise<StudioAgentRunType[]> {
    return this.studioReadRepository.findAgentRuns(studioAgentRunFilter)
  }
}

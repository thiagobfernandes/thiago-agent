import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { StudioReadRepositoryPort } from '../../domain/ports/studio-read.repository.port.js'
import type { StudioAgentType } from '../../domain/types/studio.type.js'

const AGENT_WINDOW_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

@Injectable()
export class FindStudioAgentsUseCase implements UseCasePort<void, StudioAgentType[]> {
  constructor(private readonly studioReadRepository: StudioReadRepositoryPort) {}

  async execute(): Promise<StudioAgentType[]> {
    return this.studioReadRepository.findAgents(new Date(Date.now() - AGENT_WINDOW_DAYS * DAY_MS))
  }
}

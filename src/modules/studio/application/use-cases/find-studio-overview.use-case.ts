import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { StudioReadRepositoryPort } from '../../domain/ports/studio-read.repository.port.js'
import type { StudioOverviewType } from '../../domain/types/studio.type.js'
import { buildSaoPauloDayStart } from '../builders/sao-paulo-day.builder.js'

@Injectable()
export class FindStudioOverviewUseCase implements UseCasePort<void, StudioOverviewType> {
  constructor(private readonly studioReadRepository: StudioReadRepositoryPort) {}

  async execute(): Promise<StudioOverviewType> {
    return this.studioReadRepository.findOverview(buildSaoPauloDayStart(new Date()))
  }
}

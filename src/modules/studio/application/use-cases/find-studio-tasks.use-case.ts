import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { StudioReadRepositoryPort } from '../../domain/ports/studio-read.repository.port.js'
import type { StudioTaskFilterType, StudioTaskType } from '../../domain/types/studio.type.js'

@Injectable()
export class FindStudioTasksUseCase implements UseCasePort<StudioTaskFilterType, StudioTaskType[]> {
  constructor(private readonly studioReadRepository: StudioReadRepositoryPort) {}

  async execute(studioTaskFilter: StudioTaskFilterType): Promise<StudioTaskType[]> {
    return this.studioReadRepository.findTasks(studioTaskFilter)
  }
}

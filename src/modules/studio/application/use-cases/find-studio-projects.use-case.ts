import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { StudioReadRepositoryPort } from '../../domain/ports/studio-read.repository.port.js'
import type { StudioProjectType } from '../../domain/types/studio.type.js'

@Injectable()
export class FindStudioProjectsUseCase implements UseCasePort<void, StudioProjectType[]> {
  constructor(private readonly studioReadRepository: StudioReadRepositoryPort) {}

  async execute(): Promise<StudioProjectType[]> {
    return this.studioReadRepository.findProjects()
  }
}

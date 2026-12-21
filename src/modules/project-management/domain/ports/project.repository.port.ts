import { RepositoryPort } from '../../../../shared/domain/ports/repository.port.js'
import { ProjectEntity } from '../entities/project.entity.js'
import { ProjectFilterType } from '../types/project-filter.type.js'

export abstract class ProjectRepositoryPort extends RepositoryPort<ProjectEntity, ProjectFilterType> {
  abstract registerIfAbsent(project: ProjectEntity): Promise<ProjectEntity>
  abstract lockProject(id: string): Promise<void>
  abstract findOneBySlug(slug: string): Promise<ProjectEntity | undefined>
  abstract findAllActive(): Promise<ProjectEntity[]>
  // Atômico no banco: duas demandas ao mesmo tempo nunca recebem o mesmo código.
  abstract reserveTaskNumbers(projectId: string, count: number): Promise<number[]>
}

import type { ProjectEntity } from '../entities/project.entity.js'
export abstract class ProjectCatalogPort {
  abstract entries(): Promise<ProjectEntity[]>
}

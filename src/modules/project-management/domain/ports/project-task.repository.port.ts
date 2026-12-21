import { RepositoryPort } from '../../../../shared/domain/ports/repository.port.js'
import { ProjectTaskEntity } from '../entities/project-task.entity.js'
import { ProjectTaskStatusEnum } from '../enums/project-task-status.enum.js'
import { TaskExternalReferencesType } from '../types/task-external-references.type.js'
import { ProjectTaskFilterType } from '../types/project-task-filter.type.js'

export abstract class ProjectTaskRepositoryPort extends RepositoryPort<ProjectTaskEntity, ProjectTaskFilterType> {
  abstract findOneByExecutionTaskId(executionTaskId: string): Promise<ProjectTaskEntity | undefined>
  abstract findOneByTrelloCardId(trelloCardId: string): Promise<ProjectTaskEntity | undefined>
  abstract lockDemand(demandId: string): Promise<ProjectTaskEntity[]>
  abstract findManyByDemand(demandId: string): Promise<ProjectTaskEntity[]>
  abstract findManyByProject(projectId: string, statuses?: ProjectTaskStatusEnum[]): Promise<ProjectTaskEntity[]>
  // Atualiza só os vínculos externos: não sobrescreve status ou versão gravados ao mesmo tempo pela execução.
  abstract saveExternalReferences(projectTaskId: string, externalReferences: TaskExternalReferencesType): Promise<void>
  abstract usage(projectId: string, since: Date, executionId?: string): Promise<{ tokens: number; cost: number }>
  abstract sumCostSince(projectId: string, since: Date): Promise<number>
}

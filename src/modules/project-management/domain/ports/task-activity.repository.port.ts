import { RepositoryPort } from '../../../../shared/domain/ports/repository.port.js'
import { TaskActivityEntity } from '../entities/task-activity.entity.js'
import { TaskActivityFilterType } from '../types/task-activity-filter.type.js'

export abstract class TaskActivityRepositoryPort extends RepositoryPort<TaskActivityEntity, TaskActivityFilterType> {
  abstract findTransitions(taskId: string, after: number, through: number): Promise<TaskActivityEntity[]>
  abstract recordEvent(id: string, projectId: string, type: string, resourceId: string, createdAt: Date): Promise<boolean>
  abstract findLatestByTask(taskId: string): Promise<TaskActivityEntity | undefined>
  abstract findManySince(since: Date, projectIds?: string[]): Promise<TaskActivityEntity[]>
}

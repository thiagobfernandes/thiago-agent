import { RepositoryPort } from '../../../../shared/domain/ports/repository.port.js'
import { TaskEntity } from '../entities/task.entity.js'
import { TaskFilterType } from '../types/task-filter.type.js'

export abstract class TaskRepositoryPort extends RepositoryPort<TaskEntity, TaskFilterType> {}

import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../../shared/infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { TaskEntity } from '../../domain/entities/task.entity.js'
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { TaskFilterType } from '../../domain/types/task-filter.type.js'
import { TaskOrmEntity } from './task.orm-entity.js'

@Injectable()
export class TaskTypeormRepository extends BaseRepository<TaskOrmEntity, TaskEntity, TaskFilterType> implements TaskRepositoryPort {
  protected readonly resourceName = 'Task'
  protected readonly resourceLabel = 'Tarefa'

  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, TaskOrmEntity)
  }
}

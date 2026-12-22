import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../../shared/infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { TaskActivityEntity } from '../../domain/entities/task-activity.entity.js'
import { TaskActivityRepositoryPort } from '../../domain/ports/task-activity.repository.port.js'
import { TaskActivityFilterType } from '../../domain/types/task-activity-filter.type.js'
import { IntegrationEventOrmEntity } from './integration-event.orm-entity.js'
import { TaskActivityOrmEntity } from './task-activity.orm-entity.js'

@Injectable()
export class TaskActivityTypeormRepository
  extends BaseRepository<TaskActivityOrmEntity, TaskActivityEntity, TaskActivityFilterType>
  implements TaskActivityRepositoryPort
{
  protected readonly resourceName = 'TaskActivity'
  protected readonly resourceLabel = 'Atividade da tarefa'
  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, TaskActivityOrmEntity)
  }

  async findTransitions(taskId: string, after: number, through: number): Promise<TaskActivityEntity[]> {
    const rows = await this.repository
      .createQueryBuilder('a')
      .where('a.project_task_id = :taskId', { taskId })
      .andWhere('a.task_version > :after AND a.task_version <= :through', { after, through })
      .andWhere('a.to_status IS NOT NULL')
      .orderBy('a.task_version', 'ASC')
      .getMany()
    return rows.map((row) => row.toModel())
  }

  async recordEvent(id: string, projectId: string, type: string, resourceId: string, createdAt: Date): Promise<boolean> {
    const result = await this.repository.manager
      .createQueryBuilder()
      .insert()
      .into(IntegrationEventOrmEntity)
      .values({ id, projectId, type, resourceId, createdAt })
      .orIgnore()
      .returning('id')
      .execute()
    return result.raw.length > 0
  }
  async findLatestByTask(taskId: string): Promise<TaskActivityEntity | undefined> {
    const row = await this.repository
      .createQueryBuilder('a')
      .where('a.project_task_id = :taskId', { taskId })
      .orderBy('a.created_at', 'DESC')
      .addOrderBy('a.task_version', 'DESC')
      .getOne()
    return row?.toModel()
  }

  async findManySince(since: Date, projectIds?: string[]): Promise<TaskActivityEntity[]> {
    if (projectIds?.length === 0) return []
    const query = this.repository.createQueryBuilder('activity').where('activity.created_at >= :since', { since }).orderBy('activity.created_at', 'ASC')
    if (projectIds?.length) query.andWhere('activity.project_id IN (:...projectIds)', { projectIds })
    return (await query.getMany()).map((activity) => activity.toModel())
  }
}

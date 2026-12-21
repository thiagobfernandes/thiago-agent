import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../../shared/infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectTaskStatusEnum } from '../../domain/enums/project-task-status.enum.js'
import { ProjectTaskRepositoryPort } from '../../domain/ports/project-task.repository.port.js'
import { ProjectTaskFilterType } from '../../domain/types/project-task-filter.type.js'
import { TaskExternalReferencesType } from '../../domain/types/task-external-references.type.js'
import { ProjectTaskOrmEntity } from './project-task.orm-entity.js'

@Injectable()
export class ProjectTaskTypeormRepository
  extends BaseRepository<ProjectTaskOrmEntity, ProjectTaskEntity, ProjectTaskFilterType>
  implements ProjectTaskRepositoryPort
{
  protected readonly resourceName = 'ProjectTask'
  protected readonly resourceLabel = 'Tarefa de projeto'
  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, ProjectTaskOrmEntity)
  }

  async findOneByExecutionTaskId(executionTaskId: string): Promise<ProjectTaskEntity | undefined> {
    const task = await this.repository
      .createQueryBuilder('task')
      .where('task.execution_task_ids @> jsonb_build_array(CAST(:executionTaskId AS text))', { executionTaskId })
      .getOne()
    return task?.toModel()
  }

  async findOneByTrelloCardId(trelloCardId: string): Promise<ProjectTaskEntity | undefined> {
    const task = await this.repository
      .createQueryBuilder('task')
      .where("task.external_references -> 'trello' ->> 'cardId' = :trelloCardId", { trelloCardId })
      .getOne()
    return task?.toModel()
  }

  async lockDemand(demandId: string): Promise<ProjectTaskEntity[]> {
    const rows = await this.repository
      .createQueryBuilder('task')
      .where('task.demand_id = :demandId', { demandId })
      .orderBy('task.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany()
    return rows.map((row) => row.toModel())
  }

  async findManyByDemand(demandId: string): Promise<ProjectTaskEntity[]> {
    return (await this.repository.find({ where: { demandId }, order: { code: 'ASC' } })).map((task) => task.toModel())
  }

  async findManyByProject(projectId: string, statuses?: ProjectTaskStatusEnum[]): Promise<ProjectTaskEntity[]> {
    const query = this.repository.createQueryBuilder('task').where('task.project_id = :projectId', { projectId }).orderBy('task.created_at', 'ASC')
    if (statuses?.length) query.andWhere('task.status IN (:...statuses)', { statuses })
    return (await query.getMany()).map((task) => task.toModel())
  }

  async saveExternalReferences(projectTaskId: string, externalReferences: TaskExternalReferencesType): Promise<void> {
    await this.repository.query('UPDATE project_tasks SET external_references=external_references || $1::jsonb WHERE id=$2', [
      JSON.stringify(externalReferences),
      projectTaskId,
    ])
  }

  async usage(projectId: string, since: Date, executionId?: string): Promise<{ tokens: number; cost: number }> {
    const [row] = (await this.repository.query(
      `SELECT coalesce(sum(a.total_tokens),0) AS tokens, coalesce(sum(a.estimated_cost_usd),0) AS cost
    FROM agent_executions a JOIN project_tasks t ON t.execution_task_ids @> jsonb_build_array(a.task_id::text)
    WHERE t.project_id=$1 AND a.started_at >= $2 AND ($3::uuid IS NULL OR a.task_id=$3)`,
      [projectId, since, executionId ?? null],
    )) as { tokens: string; cost: string }[]
    return { tokens: Number(row.tokens), cost: Number(row.cost) }
  }
  async sumCostSince(projectId: string, since: Date): Promise<number> {
    return (await this.usage(projectId, since)).cost
  }
}

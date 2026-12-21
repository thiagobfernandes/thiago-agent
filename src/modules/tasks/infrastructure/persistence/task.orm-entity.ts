import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { NumericColumnTransformer } from '../../../../shared/infrastructure/database/numeric-column.transformer.js'
import { TaskEntity } from '../../domain/entities/task.entity.js'
import { TaskOriginEnum } from '../../domain/enums/task-origin.enum.js'
import { TaskStatusEnum } from '../../domain/enums/task-status.enum.js'

@Entity('tasks')
@Index('idx_tasks_status', ['status'])
@Index('idx_tasks_requester_id', ['requesterId'])
@Index('idx_tasks_created_at', ['createdAt'])
export class TaskOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'text', name: 'request' })
  request: string

  @Column({ type: 'enum', enum: TaskOriginEnum, name: 'origin' })
  origin: TaskOriginEnum

  @Column({ type: 'text', name: 'requester_id', nullable: true })
  requesterId: string | null

  @Column({ type: 'enum', enum: TaskStatusEnum, name: 'status' })
  status: TaskStatusEnum

  @Column({ type: 'text', name: 'result', nullable: true })
  result: string | null

  @Column({ type: 'text', name: 'failure_reason', nullable: true })
  failureReason: string | null

  @Column({ type: 'boolean', name: 'review_approved', nullable: true })
  reviewApproved: boolean | null

  @Column({ type: 'numeric', name: 'total_cost_usd', precision: 12, scale: 6, nullable: true, transformer: NumericColumnTransformer })
  totalCostUsd: number | null

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt: Date | null

  @Column({ type: 'timestamptz', name: 'finished_at', nullable: true })
  finishedAt: Date | null

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date

  static fromModel(taskEntity: TaskEntity): TaskOrmEntity {
    const taskProps = taskEntity.toProps()
    const taskOrmEntity = new TaskOrmEntity()
    taskOrmEntity.id = taskProps.id
    taskOrmEntity.request = taskProps.request
    taskOrmEntity.origin = taskProps.origin
    taskOrmEntity.requesterId = taskProps.requesterId ?? null
    taskOrmEntity.status = taskProps.status
    taskOrmEntity.result = taskProps.result ?? null
    taskOrmEntity.failureReason = taskProps.failureReason ?? null
    taskOrmEntity.reviewApproved = taskProps.reviewApproved ?? null
    taskOrmEntity.totalCostUsd = taskProps.totalCostUsd ?? null
    taskOrmEntity.startedAt = taskProps.startedAt ?? null
    taskOrmEntity.finishedAt = taskProps.finishedAt ?? null
    taskOrmEntity.createdAt = taskProps.createdAt
    taskOrmEntity.updatedAt = taskProps.updatedAt
    return taskOrmEntity
  }

  toModel(): TaskEntity {
    return TaskEntity.restore({
      id: this.id,
      request: this.request,
      origin: this.origin,
      requesterId: this.requesterId ?? undefined,
      status: this.status,
      result: this.result ?? undefined,
      failureReason: this.failureReason ?? undefined,
      reviewApproved: this.reviewApproved ?? undefined,
      totalCostUsd: this.totalCostUsd ?? undefined,
      startedAt: this.startedAt ?? undefined,
      finishedAt: this.finishedAt ?? undefined,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    })
  }
}

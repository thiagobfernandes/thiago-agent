import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { TaskActivityEntity } from '../../domain/entities/task-activity.entity.js'
import { ProjectTaskStatusEnum } from '../../domain/enums/project-task-status.enum.js'
import { TaskActivityTypeEnum } from '../../domain/enums/task-activity-type.enum.js'

@Entity('task_activities')
@Index('idx_task_activities_project_created', ['projectId', 'createdAt'])
@Index('idx_task_activities_task_created', ['projectTaskId', 'createdAt'])
export class TaskActivityOrmEntity {
  @PrimaryColumn({ type: 'uuid' }) id: string
  @Column({ type: 'uuid', name: 'project_id' }) projectId: string
  @Column({ type: 'uuid', name: 'project_task_id' }) projectTaskId: string
  @Column({ type: 'enum', enum: TaskActivityTypeEnum, enumName: 'task_activity_type_enum' }) type: TaskActivityTypeEnum
  @Column({ type: 'integer', name: 'task_version', nullable: true }) taskVersion: number | null
  @Column({ type: 'text' }) actor: string
  @Column({ type: 'enum', enum: ProjectTaskStatusEnum, enumName: 'project_task_status_enum', name: 'from_status', nullable: true })
  fromStatus: ProjectTaskStatusEnum | null
  @Column({ type: 'enum', enum: ProjectTaskStatusEnum, enumName: 'project_task_status_enum', name: 'to_status', nullable: true })
  toStatus: ProjectTaskStatusEnum | null
  @Column({ type: 'text' }) summary: string
  @Column({ type: 'timestamptz', name: 'created_at' }) createdAt: Date

  static fromModel(model: TaskActivityEntity): TaskActivityOrmEntity {
    const props = model.toProps()
    return Object.assign(new TaskActivityOrmEntity(), props, { fromStatus: props.fromStatus ?? null, toStatus: props.toStatus ?? null })
  }

  toModel(): TaskActivityEntity {
    return TaskActivityEntity.restore({
      id: this.id,
      projectId: this.projectId,
      projectTaskId: this.projectTaskId,
      type: this.type,
      actor: this.actor,
      taskVersion: this.taskVersion ?? undefined,
      fromStatus: this.fromStatus ?? undefined,
      toStatus: this.toStatus ?? undefined,
      summary: this.summary,
      createdAt: this.createdAt,
    })
  }
}

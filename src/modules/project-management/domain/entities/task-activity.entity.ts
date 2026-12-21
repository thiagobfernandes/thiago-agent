import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { ProjectTaskStatusEnum } from '../enums/project-task-status.enum.js'
import { TaskActivityTypeEnum } from '../enums/task-activity-type.enum.js'

export type TaskActivityPropsType = {
  id: string
  projectId: string
  projectTaskId: string
  type: TaskActivityTypeEnum
  actor: string
  taskVersion?: number
  fromStatus?: ProjectTaskStatusEnum
  toStatus?: ProjectTaskStatusEnum
  summary: string
  createdAt: Date
}

export type CreateTaskActivityPropsType = Omit<TaskActivityPropsType, 'id' | 'createdAt'>

const MAX_SUMMARY_LENGTH = 1_000

export class TaskActivityEntity extends BaseEntity<TaskActivityPropsType> {
  private constructor(taskActivityProps: TaskActivityPropsType) {
    super(taskActivityProps)
  }

  static create(createTaskActivityProps: CreateTaskActivityPropsType): TaskActivityEntity {
    return new TaskActivityEntity({
      ...createTaskActivityProps,
      summary: createTaskActivityProps.summary.slice(0, MAX_SUMMARY_LENGTH),
      id: randomUUID(),
      createdAt: new Date(),
    })
  }

  static restore(taskActivityProps: TaskActivityPropsType): TaskActivityEntity {
    return new TaskActivityEntity({ ...taskActivityProps })
  }

  get projectId(): string {
    return this.props.projectId
  }

  get projectTaskId(): string {
    return this.props.projectTaskId
  }

  get type(): TaskActivityTypeEnum {
    return this.props.type
  }

  get actor(): string {
    return this.props.actor
  }

  get toStatus(): ProjectTaskStatusEnum | undefined {
    return this.props.toStatus
  }

  get summary(): string {
    return this.props.summary
  }
}

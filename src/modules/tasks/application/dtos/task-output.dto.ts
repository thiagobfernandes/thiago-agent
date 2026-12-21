import { TaskEntity } from '../../domain/entities/task.entity.js'
import { TaskOriginEnum } from '../../domain/enums/task-origin.enum.js'
import { TaskStatusEnum } from '../../domain/enums/task-status.enum.js'

export class TaskOutputDTO {
  id!: string
  request!: string
  origin!: TaskOriginEnum
  status!: TaskStatusEnum
  requesterId?: string
  result?: string
  failureReason?: string
  reviewApproved?: boolean
  totalCostUsd?: number
  startedAt?: Date
  finishedAt?: Date
  createdAt!: Date
  updatedAt!: Date

  static fromEntity(taskEntity: TaskEntity): TaskOutputDTO {
    const taskOutputDTO = new TaskOutputDTO()
    taskOutputDTO.id = taskEntity.id
    taskOutputDTO.request = taskEntity.request
    taskOutputDTO.origin = taskEntity.origin
    taskOutputDTO.status = taskEntity.status
    taskOutputDTO.requesterId = taskEntity.requesterId
    taskOutputDTO.result = taskEntity.result
    taskOutputDTO.failureReason = taskEntity.failureReason
    taskOutputDTO.reviewApproved = taskEntity.reviewApproved
    taskOutputDTO.totalCostUsd = taskEntity.totalCostUsd
    taskOutputDTO.startedAt = taskEntity.startedAt
    taskOutputDTO.finishedAt = taskEntity.finishedAt
    taskOutputDTO.createdAt = taskEntity.createdAt
    taskOutputDTO.updatedAt = taskEntity.updatedAt
    return taskOutputDTO
  }
}

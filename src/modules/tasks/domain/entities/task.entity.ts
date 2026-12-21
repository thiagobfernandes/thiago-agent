import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { TaskOriginEnum } from '../enums/task-origin.enum.js'
import { TaskStatusEnum } from '../enums/task-status.enum.js'
import { TaskCompletionType } from '../types/task-completion.type.js'

export type TaskPropsType = {
  id: string
  request: string
  origin: TaskOriginEnum
  requesterId?: string
  status: TaskStatusEnum
  result?: string
  failureReason?: string
  reviewApproved?: boolean
  totalCostUsd?: number
  startedAt?: Date
  finishedAt?: Date
  createdAt: Date
  updatedAt: Date
}

export type CreateTaskPropsType = Pick<TaskPropsType, 'request' | 'origin' | 'requesterId'>

export class TaskEntity extends BaseEntity<TaskPropsType> {
  private constructor(taskProps: TaskPropsType) {
    super(taskProps)
  }

  static create(createTaskProps: CreateTaskPropsType): TaskEntity {
    const now = new Date()
    return new TaskEntity({ ...createTaskProps, id: randomUUID(), status: TaskStatusEnum.QUEUED, createdAt: now, updatedAt: now })
  }

  static restore(taskProps: TaskPropsType): TaskEntity {
    return new TaskEntity({ ...taskProps })
  }

  get request(): string {
    return this.props.request
  }

  get origin(): TaskOriginEnum {
    return this.props.origin
  }

  get requesterId(): string | undefined {
    return this.props.requesterId
  }

  get status(): TaskStatusEnum {
    return this.props.status
  }

  get result(): string | undefined {
    return this.props.result
  }

  get failureReason(): string | undefined {
    return this.props.failureReason
  }

  get reviewApproved(): boolean | undefined {
    return this.props.reviewApproved
  }

  get totalCostUsd(): number | undefined {
    return this.props.totalCostUsd
  }

  get startedAt(): Date | undefined {
    return this.props.startedAt
  }

  get finishedAt(): Date | undefined {
    return this.props.finishedAt
  }

  get updatedAt(): Date {
    return this.props.updatedAt
  }

  start(): void {
    this.validateTransition('start-task', [TaskStatusEnum.QUEUED])
    this.props.status = TaskStatusEnum.RUNNING
    this.props.startedAt = new Date()
    this.touch()
  }

  complete(taskCompletion: TaskCompletionType): void {
    this.validateTransition('complete-task', [TaskStatusEnum.RUNNING])
    this.props.status = TaskStatusEnum.COMPLETED
    this.props.result = taskCompletion.result
    this.props.reviewApproved = taskCompletion.reviewApproved
    this.props.totalCostUsd = taskCompletion.totalCostUsd
    this.finish()
  }

  fail(failureReason: string): void {
    this.validateTransition('fail-task', [TaskStatusEnum.QUEUED, TaskStatusEnum.RUNNING])
    this.props.status = TaskStatusEnum.FAILED
    this.props.failureReason = failureReason
    this.finish()
  }

  // Retomada pedida pelo dono: falhou, ou terminou com a revisão reprovada. O diário de etapas guarda o que já foi feito.
  requeue(): void {
    const reviewRejected = this.props.status === TaskStatusEnum.COMPLETED && this.props.reviewApproved === false
    if (this.props.status !== TaskStatusEnum.FAILED && !reviewRejected) {
      throw new DomainException('requeue-task', 'invalid status', `task ${this.props.id} is ${this.props.status}`, ExceptionStatusEnum.CONFLICT)
    }
    this.props.status = TaskStatusEnum.QUEUED
    this.props.failureReason = undefined
    this.props.finishedAt = undefined
    this.touch()
  }

  get isReviewRejected(): boolean {
    return this.props.status === TaskStatusEnum.COMPLETED && this.props.reviewApproved === false
  }

  private validateTransition(operation: string, allowedStatuses: TaskStatusEnum[]): void {
    if (!allowedStatuses.includes(this.props.status)) {
      throw new DomainException(operation, 'invalid status', `task ${this.props.id} is ${this.props.status}`, ExceptionStatusEnum.CONFLICT)
    }
  }

  private finish(): void {
    this.props.finishedAt = new Date()
    this.touch()
  }

  private touch(): void {
    this.props.updatedAt = new Date()
  }
}

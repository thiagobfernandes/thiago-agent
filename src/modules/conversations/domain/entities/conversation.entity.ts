import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ConversationChannelEnum } from '../enums/conversation-channel.enum.js'
import { ConversationStatusEnum } from '../enums/conversation-status.enum.js'

export type PendingProjectType = { request: string; projectId?: string; code?: string; rootId?: string }

export type ConversationPropsType = {
  id: string
  channel: ConversationChannelEnum
  requesterId: string
  status: ConversationStatusEnum
  pendingPlan?: string
  pendingProject?: PendingProjectType
  createdAt: Date
  updatedAt: Date
}

export type CreateConversationPropsType = Pick<ConversationPropsType, 'channel' | 'requesterId'>

export class ConversationEntity extends BaseEntity<ConversationPropsType> {
  private constructor(conversationProps: ConversationPropsType) {
    super(conversationProps)
  }

  static create(createConversationProps: CreateConversationPropsType): ConversationEntity {
    const now = new Date()
    return new ConversationEntity({ ...createConversationProps, id: randomUUID(), status: ConversationStatusEnum.IDLE, createdAt: now, updatedAt: now })
  }

  static restore(conversationProps: ConversationPropsType): ConversationEntity {
    return new ConversationEntity({ ...conversationProps })
  }

  get channel(): ConversationChannelEnum {
    return this.props.channel
  }

  get requesterId(): string {
    return this.props.requesterId
  }

  get status(): ConversationStatusEnum {
    return this.props.status
  }

  get pendingPlan(): string | undefined {
    return this.props.pendingPlan
  }

  get updatedAt(): Date {
    return this.props.updatedAt
  }

  get pendingProject(): PendingProjectType | undefined {
    return this.props.pendingProject
  }

  proposePlan(plan: string, project?: PendingProjectType): void {
    if (!plan.trim()) {
      throw new DomainException('propose-plan', 'invalid plan', 'plan is required', ExceptionStatusEnum.UNPROCESSABLE)
    }
    this.props.status = ConversationStatusEnum.PLANNING
    this.props.pendingProject = project
    this.props.pendingPlan = plan
    this.touch()
  }

  approvePlan(): string {
    if (this.props.status !== ConversationStatusEnum.PLANNING || !this.props.pendingPlan) {
      throw new DomainException('approve-plan', 'invalid status', `conversation ${this.props.id} has no plan under discussion`, ExceptionStatusEnum.CONFLICT)
    }
    const approvedPlan = this.props.pendingPlan
    this.closePlanning()
    return approvedPlan
  }

  closePlanning(): void {
    this.props.status = ConversationStatusEnum.IDLE
    this.props.pendingProject = undefined
    this.props.pendingPlan = undefined
    this.touch()
  }

  private touch(): void {
    this.props.updatedAt = new Date()
  }
}

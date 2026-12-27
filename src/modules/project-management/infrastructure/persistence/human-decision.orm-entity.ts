import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { HumanDecisionStatusEnum } from '../../domain/enums/human-decision-status.enum.js'
import type { HumanDecisionOptionType, HumanDecisionType } from '../../domain/types/human-decision.type.js'

@Entity('human_decisions')
@Index('idx_human_decisions_project_task_id_question_version', ['projectTaskId', 'questionVersion'], { unique: true })
@Index('idx_human_decisions_status_created_at', ['status', 'createdAt'])
export class HumanDecisionOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'uuid', name: 'project_id' })
  projectId: string

  @Column({ type: 'uuid', name: 'project_task_id' })
  projectTaskId: string

  @Column({ type: 'uuid', name: 'execution_task_id' })
  executionTaskId: string

  @Column({ type: 'text', name: 'account' })
  account: string

  @Column({ type: 'text', name: 'requester_id', nullable: true })
  requesterId: string | null

  @Column({ type: 'int', name: 'question_version' })
  questionVersion: number

  @Column({ type: 'text', name: 'question' })
  question: string

  @Column({ type: 'jsonb', name: 'options', default: () => "'[]'" })
  options: HumanDecisionOptionType[]

  @Column({ type: 'text', name: 'status' })
  status: HumanDecisionStatusEnum

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'sent_at', nullable: true })
  sentAt: Date | null

  @Column({ type: 'timestamptz', name: 'answered_at', nullable: true })
  answeredAt: Date | null

  @Column({ type: 'text', name: 'answered_by', nullable: true })
  answeredBy: string | null

  @Column({ type: 'text', name: 'response_message_id', nullable: true })
  responseMessageId: string | null

  @Column({ type: 'text', name: 'response', nullable: true })
  response: string | null

  @Column({ type: 'uuid', name: 'resumed_execution_task_id', nullable: true })
  resumedExecutionTaskId: string | null

  @Column({ type: 'timestamptz', name: 'resumed_at', nullable: true })
  resumedAt: Date | null

  static fromModel(humanDecision: HumanDecisionType): HumanDecisionOrmEntity {
    const humanDecisionOrmEntity = new HumanDecisionOrmEntity()
    humanDecisionOrmEntity.id = humanDecision.id
    humanDecisionOrmEntity.projectId = humanDecision.projectId
    humanDecisionOrmEntity.projectTaskId = humanDecision.projectTaskId
    humanDecisionOrmEntity.executionTaskId = humanDecision.executionTaskId
    humanDecisionOrmEntity.account = humanDecision.account
    humanDecisionOrmEntity.requesterId = humanDecision.requesterId ?? null
    humanDecisionOrmEntity.questionVersion = humanDecision.questionVersion
    humanDecisionOrmEntity.question = humanDecision.question
    humanDecisionOrmEntity.options = humanDecision.options
    humanDecisionOrmEntity.status = humanDecision.status
    humanDecisionOrmEntity.createdAt = humanDecision.createdAt
    humanDecisionOrmEntity.sentAt = humanDecision.sentAt ?? null
    humanDecisionOrmEntity.answeredAt = humanDecision.answeredAt ?? null
    humanDecisionOrmEntity.answeredBy = humanDecision.answeredBy ?? null
    humanDecisionOrmEntity.responseMessageId = humanDecision.responseMessageId ?? null
    humanDecisionOrmEntity.response = humanDecision.response ?? null
    humanDecisionOrmEntity.resumedExecutionTaskId = humanDecision.resumedExecutionTaskId ?? null
    humanDecisionOrmEntity.resumedAt = humanDecision.resumedAt ?? null
    return humanDecisionOrmEntity
  }

  toModel(): HumanDecisionType {
    return {
      id: this.id,
      projectId: this.projectId,
      projectTaskId: this.projectTaskId,
      executionTaskId: this.executionTaskId,
      account: this.account,
      requesterId: this.requesterId ?? undefined,
      questionVersion: this.questionVersion,
      question: this.question,
      options: this.options,
      status: this.status,
      createdAt: this.createdAt,
      sentAt: this.sentAt ?? undefined,
      answeredAt: this.answeredAt ?? undefined,
      answeredBy: this.answeredBy ?? undefined,
      responseMessageId: this.responseMessageId ?? undefined,
      response: this.response ?? undefined,
      resumedExecutionTaskId: this.resumedExecutionTaskId ?? undefined,
      resumedAt: this.resumedAt ?? undefined,
    }
  }
}

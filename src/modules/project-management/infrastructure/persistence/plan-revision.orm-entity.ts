import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { PlanRevisionReasonEnum } from '../../domain/enums/plan-revision-reason.enum.js'
import type { PlanApprovalMethodType, PlanRevisionDetailsType, PlanRevisionType } from '../../domain/types/plan-revision.type.js'

@Entity('plan_revisions')
@Index('idx_plan_revisions_demand_id_revision', ['demandId', 'revision'], { unique: true })
@Index('idx_plan_revisions_requester_id_shown_at', ['requesterId', 'shownAt'])
export class PlanRevisionOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'uuid', name: 'demand_id' })
  demandId: string

  @Column({ type: 'uuid', name: 'project_id' })
  projectId: string

  @Column({ type: 'text', name: 'requester_id' })
  requesterId: string

  @Column({ type: 'int', name: 'revision' })
  revision: number

  @Column({ type: 'text', name: 'author' })
  author: string

  @Column({ type: 'text', name: 'reason' })
  reason: PlanRevisionReasonEnum

  @Column({ type: 'text', name: 'operation' })
  operation: string

  @Column({ type: 'jsonb', name: 'repositories', default: () => "'[]'" })
  repositories: string[]

  @Column({ type: 'jsonb', name: 'acceptance_criteria', default: () => "'[]'" })
  acceptanceCriteria: string[]

  @Column({ type: 'text', name: 'plan_text' })
  planText: string

  @Column({ type: 'jsonb', name: 'details', nullable: true })
  details: PlanRevisionDetailsType | null

  @Column({ type: 'uuid', name: 'supersedes_demand_id', nullable: true })
  supersedesDemandId: string | null

  @Column({ type: 'timestamptz', name: 'shown_at' })
  shownAt: Date

  @Column({ type: 'timestamptz', name: 'approved_at', nullable: true })
  approvedAt: Date | null

  @Column({ type: 'text', name: 'approval_event_id', nullable: true })
  approvalEventId: string | null

  @Column({ type: 'text', name: 'approval_method', nullable: true })
  approvalMethod: PlanApprovalMethodType | null

  static fromModel(planRevision: PlanRevisionType): PlanRevisionOrmEntity {
    const planRevisionOrmEntity = new PlanRevisionOrmEntity()
    planRevisionOrmEntity.id = planRevision.id
    planRevisionOrmEntity.demandId = planRevision.demandId
    planRevisionOrmEntity.projectId = planRevision.projectId
    planRevisionOrmEntity.requesterId = planRevision.requesterId
    planRevisionOrmEntity.revision = planRevision.revision
    planRevisionOrmEntity.author = planRevision.author
    planRevisionOrmEntity.reason = planRevision.reason
    planRevisionOrmEntity.operation = planRevision.operation
    planRevisionOrmEntity.repositories = planRevision.repositories
    planRevisionOrmEntity.acceptanceCriteria = planRevision.acceptanceCriteria
    planRevisionOrmEntity.planText = planRevision.planText
    planRevisionOrmEntity.details = planRevision.details ?? null
    planRevisionOrmEntity.supersedesDemandId = planRevision.supersedesDemandId ?? null
    planRevisionOrmEntity.shownAt = planRevision.shownAt
    planRevisionOrmEntity.approvedAt = planRevision.approvedAt ?? null
    planRevisionOrmEntity.approvalEventId = planRevision.approvalEventId ?? null
    planRevisionOrmEntity.approvalMethod = planRevision.approvalMethod ?? null
    return planRevisionOrmEntity
  }

  toModel(): PlanRevisionType {
    return {
      id: this.id,
      demandId: this.demandId,
      projectId: this.projectId,
      requesterId: this.requesterId,
      revision: this.revision,
      author: this.author,
      reason: this.reason,
      operation: this.operation,
      repositories: this.repositories,
      acceptanceCriteria: this.acceptanceCriteria,
      planText: this.planText,
      details: this.details ?? undefined,
      supersedesDemandId: this.supersedesDemandId ?? undefined,
      shownAt: this.shownAt,
      approvedAt: this.approvedAt ?? undefined,
      approvalEventId: this.approvalEventId ?? undefined,
      approvalMethod: this.approvalMethod ?? undefined,
    }
  }
}

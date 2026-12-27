import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { NumericColumnTransformer } from '../../../../shared/infrastructure/database/numeric-column.transformer.js'
import type { ArgosActionEnum, ArgosVerdictEnum } from '../../../agents/index.js'
import type { ArgosReviewType, ArgosSubjectKindEnum } from '../../domain/types/argos-review.type.js'

@Entity('argos_reviews')
@Index('idx_argos_reviews_dedupe_key', ['dedupeKey'], { unique: true })
@Index('idx_argos_reviews_budget_key_created_at', ['budgetKey', 'createdAt'])
@Index('idx_argos_reviews_created_at', ['createdAt'])
export class ArgosReviewOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'text', name: 'dedupe_key' })
  dedupeKey: string

  @Column({ type: 'text', name: 'subject_kind' })
  subjectKind: ArgosSubjectKindEnum

  @Column({ type: 'text', name: 'subject_id' })
  subjectId: string

  @Column({ type: 'text', name: 'budget_key' })
  budgetKey: string

  @Column({ type: 'text', name: 'task_code', nullable: true })
  taskCode: string | null

  @Column({ type: 'text', name: 'mode' })
  mode: string

  @Column({ type: 'text', name: 'provider' })
  provider: string

  @Column({ type: 'int', name: 'review_round' })
  reviewRound: number

  @Column({ type: 'text', name: 'verdict' })
  verdict: ArgosVerdictEnum

  @Column({ type: 'text', name: 'recommended_action' })
  recommendedAction: ArgosActionEnum

  @Column({ type: 'boolean', name: 'goal_satisfied' })
  goalSatisfied: boolean

  @Column({ type: 'boolean', name: 'requires_human_decision' })
  requiresHumanDecision: boolean

  @Column({ type: 'real', name: 'confidence' })
  confidence: number

  @Column({ type: 'jsonb', name: 'findings' })
  findings: Pick<ArgosReviewType, 'confirmedFacts' | 'missingEvidence' | 'contradictions' | 'followUpMessage'>

  @Column({ type: 'text', name: 'reason_summary' })
  reasonSummary: string

  @Column({ type: 'uuid', name: 'agent_execution_id', nullable: true })
  agentExecutionId: string | null

  // Nulo = desconhecido (provedor não informa ou a chamada falhou). Zero só quando nenhum modelo rodou.
  @Column({ type: 'numeric', name: 'cost_usd', precision: 12, scale: 6, nullable: true, transformer: NumericColumnTransformer })
  costUsd: number | null

  @Column({ type: 'int', name: 'duration_ms' })
  durationMs: number

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  static fromModel(argosReview: ArgosReviewType): ArgosReviewOrmEntity {
    const { confirmedFacts, missingEvidence, contradictions, followUpMessage, usage } = argosReview
    return Object.assign(new ArgosReviewOrmEntity(), {
      id: argosReview.id,
      dedupeKey: argosReview.dedupeKey,
      subjectKind: argosReview.subjectKind,
      subjectId: argosReview.subjectId,
      budgetKey: argosReview.budgetKey,
      taskCode: argosReview.taskCode ?? null,
      mode: argosReview.mode,
      provider: argosReview.provider,
      reviewRound: argosReview.reviewRound,
      verdict: argosReview.verdict,
      recommendedAction: argosReview.recommendedAction,
      goalSatisfied: argosReview.goalSatisfied,
      requiresHumanDecision: argosReview.requiresHumanDecision,
      confidence: argosReview.confidence,
      findings: { confirmedFacts, missingEvidence, contradictions, followUpMessage },
      reasonSummary: argosReview.reasonSummary,
      agentExecutionId: usage.executionId ?? null,
      costUsd: usage.costUsd ?? null,
      durationMs: Math.round(usage.durationMs),
      createdAt: argosReview.createdAt,
    })
  }

  toModel(): ArgosReviewType {
    return {
      ...this.findings,
      id: this.id,
      dedupeKey: this.dedupeKey,
      subjectKind: this.subjectKind,
      subjectId: this.subjectId,
      budgetKey: this.budgetKey,
      taskCode: this.taskCode ?? undefined,
      mode: this.mode,
      provider: this.provider,
      reviewRound: this.reviewRound,
      verdict: this.verdict,
      recommendedAction: this.recommendedAction,
      goalSatisfied: this.goalSatisfied,
      requiresHumanDecision: this.requiresHumanDecision,
      confidence: this.confidence,
      reasonSummary: this.reasonSummary,
      usage: { executionId: this.agentExecutionId ?? undefined, costUsd: this.costUsd ?? undefined, durationMs: this.durationMs },
      createdAt: this.createdAt,
    }
  }
}

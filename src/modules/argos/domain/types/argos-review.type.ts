import type { ArgosOutputType } from '../../../agents/index.js'

export enum ArgosSubjectKindEnum {
  REPLY = 'reply',
  DELIVERY = 'delivery',
}

// Fatos já conferidos pelo backend. O que não se sabe fica indefinido, nunca suposto.
export type ArgosFactsType = {
  taskCode?: string
  // Condição real da execução (execution-health), não o status do cartão.
  executionCondition?: string
  asksOperationalState?: boolean
  awaitingHuman?: boolean
  reviewApproved?: boolean
  changedFiles?: number
  openReviewIssues?: string[]
}

export type ArgosSubjectType = {
  kind: ArgosSubjectKindEnum
  subjectId: string
  // Onde o orçamento é somado: a tarefa ou a conversa.
  budgetKey: string
  author: string
  professional: boolean
  goal: string
  answer: string
  evidence: string
  facts: ArgosFactsType
  round: number
  previousFollowUps: string[]
  previousAnswers: string[]
}

export type ArgosUsageType = { tokens?: number; costUsd?: number; durationMs: number; executionId?: string }

export type ArgosReviewType = ArgosOutputType & {
  id: string
  dedupeKey: string
  subjectKind: ArgosSubjectKindEnum
  subjectId: string
  budgetKey: string
  taskCode?: string
  mode: string
  provider: string
  reviewRound: number
  usage: ArgosUsageType
  createdAt: Date
}

export type ArgosSpendType = { reviews: number; knownCostUsd: number }

import { PlanRevisionReasonEnum } from '../enums/plan-revision-reason.enum.js'

// Revisão de plano exibida ao solicitante. Append-only: nada é apagado, só a aprovação é marcada.
export type PlanRevisionType = {
  id: string
  demandId: string
  projectId: string
  // Solicitante (chat) que viu a revisão: o vínculo entre conversa e demanda.
  requesterId: string
  revision: number
  author: string
  reason: PlanRevisionReasonEnum
  operation: string
  repositories: string[]
  acceptanceCriteria: string[]
  planText: string
  // Demanda anterior que esta revisão substituiu (complemento que abriu outro código).
  supersedesDemandId?: string
  shownAt: Date
  approvedAt?: Date
  approvalEventId?: string
}

export type CreatePlanRevisionType = Omit<PlanRevisionType, 'id' | 'revision' | 'approvedAt' | 'approvalEventId'>

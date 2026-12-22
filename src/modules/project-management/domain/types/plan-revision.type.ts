import { PlanRevisionReasonEnum } from '../enums/plan-revision-reason.enum.js'

// Campos do plano que valem para a demanda inteira, guardados com a revisão para o cartão mostrar a mesma versão.
export type PlanRevisionDetailsType = {
  outOfScope: string[]
  assumptions: string[]
  risks: string[]
  complexity?: 'low' | 'medium' | 'high'
  complexityReason?: string
  estimatedCostUsd: number | null
}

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
  details?: PlanRevisionDetailsType
  // Demanda anterior que esta revisão substituiu (complemento que abriu outro código).
  supersedesDemandId?: string
  shownAt: Date
  approvedAt?: Date
  approvalEventId?: string
  // 'code' = “aprovo CÓDIGO”; 'implicit' = “sim”/“pode seguir” para o pedido de aprovação vigente.
  approvalMethod?: PlanApprovalMethodType
}

export type PlanApprovalMethodType = 'code' | 'implicit'

export type PlanApprovalType = { approvedAt: Date; approvalEventId?: string; approvalMethod: PlanApprovalMethodType }

export type CreatePlanRevisionType = Omit<PlanRevisionType, 'id' | 'revision' | 'approvedAt' | 'approvalEventId' | 'approvalMethod'>

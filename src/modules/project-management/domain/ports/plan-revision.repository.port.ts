import type { PlanApprovalType, CreatePlanRevisionType, PlanRevisionType } from '../types/plan-revision.type.js'

export abstract class PlanRevisionRepositoryPort {
  // Número da revisão = última da demanda + 1. Chamado com o projeto travado; o índice único é a última defesa.
  abstract append(createPlanRevision: CreatePlanRevisionType): Promise<PlanRevisionType>
  abstract findLatestByDemand(demandId: string): Promise<PlanRevisionType | undefined>
  // Mais recentes primeiro.
  abstract findRecentByRequester(requesterId: string, limit: number): Promise<PlanRevisionType[]>
  abstract markApproved(planRevisionId: string, approval: PlanApprovalType): Promise<void>
}

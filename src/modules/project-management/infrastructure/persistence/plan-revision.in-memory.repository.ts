import { randomUUID } from 'node:crypto'
import { PlanRevisionRepositoryPort } from '../../domain/ports/plan-revision.repository.port.js'
import type { CreatePlanRevisionType, PlanRevisionType } from '../../domain/types/plan-revision.type.js'

// Mesma semântica do adapter TypeORM, para testes sem banco.
export class PlanRevisionInMemoryRepository extends PlanRevisionRepositoryPort {
  readonly revisions: PlanRevisionType[] = []

  async append(createPlanRevision: CreatePlanRevisionType): Promise<PlanRevisionType> {
    const latest = await this.findLatestByDemand(createPlanRevision.demandId)
    const planRevision: PlanRevisionType = { ...createPlanRevision, id: randomUUID(), revision: (latest?.revision ?? 0) + 1 }
    this.revisions.push(planRevision)
    return { ...planRevision }
  }

  async findLatestByDemand(demandId: string): Promise<PlanRevisionType | undefined> {
    const latest = this.revisions.filter((planRevision) => planRevision.demandId === demandId).sort((left, right) => right.revision - left.revision)[0]
    return latest && { ...latest }
  }

  async findRecentByRequester(requesterId: string, limit: number): Promise<PlanRevisionType[]> {
    return this.revisions
      .filter((planRevision) => planRevision.requesterId === requesterId)
      .sort((left, right) => right.shownAt.getTime() - left.shownAt.getTime())
      .slice(0, limit)
      .map((planRevision) => ({ ...planRevision }))
  }

  async markApproved(planRevisionId: string, approvedAt: Date, approvalEventId?: string): Promise<void> {
    const planRevision = this.revisions.find((candidate) => candidate.id === planRevisionId)
    if (planRevision) Object.assign(planRevision, { approvedAt, approvalEventId })
  }
}

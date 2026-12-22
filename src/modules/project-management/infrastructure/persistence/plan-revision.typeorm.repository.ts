import { randomUUID } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { Repository } from 'typeorm'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { PlanRevisionRepositoryPort } from '../../domain/ports/plan-revision.repository.port.js'
import type { CreatePlanRevisionType, PlanApprovalType, PlanRevisionType } from '../../domain/types/plan-revision.type.js'
import { PlanRevisionOrmEntity } from './plan-revision.orm-entity.js'

@Injectable()
export class PlanRevisionTypeormRepository extends PlanRevisionRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<PlanRevisionOrmEntity> {
    return this.transactionalManager.manager.getRepository(PlanRevisionOrmEntity)
  }

  async append(createPlanRevision: CreatePlanRevisionType): Promise<PlanRevisionType> {
    const latest = await this.findLatestByDemand(createPlanRevision.demandId)
    const planRevision: PlanRevisionType = { ...createPlanRevision, id: randomUUID(), revision: (latest?.revision ?? 0) + 1 }
    await this.repository.insert(PlanRevisionOrmEntity.fromModel(planRevision))
    return planRevision
  }

  async findLatestByDemand(demandId: string): Promise<PlanRevisionType | undefined> {
    const planRevisionOrmEntity = await this.repository.findOne({ where: { demandId }, order: { revision: 'DESC' } })
    return planRevisionOrmEntity?.toModel()
  }

  async findRecentByRequester(requesterId: string, limit: number): Promise<PlanRevisionType[]> {
    const planRevisionOrmEntities = await this.repository.find({ where: { requesterId }, order: { shownAt: 'DESC' }, take: limit })
    return planRevisionOrmEntities.map((planRevisionOrmEntity) => planRevisionOrmEntity.toModel())
  }

  async markApproved(planRevisionId: string, { approvedAt, approvalEventId, approvalMethod }: PlanApprovalType): Promise<void> {
    await this.repository.update({ id: planRevisionId }, { approvedAt, approvalEventId: approvalEventId ?? null, approvalMethod })
  }
}

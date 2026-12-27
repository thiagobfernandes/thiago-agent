import { Injectable } from '@nestjs/common'
import { MoreThanOrEqual, Repository } from 'typeorm'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ArgosReviewRepositoryPort } from '../../domain/ports/argos-review.repository.port.js'
import type { ArgosReviewType, ArgosSpendType } from '../../domain/types/argos-review.type.js'
import { ArgosReviewOrmEntity } from './argos-review.orm-entity.js'

@Injectable()
export class ArgosReviewTypeormRepository extends ArgosReviewRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<ArgosReviewOrmEntity> {
    return this.transactionalManager.manager.getRepository(ArgosReviewOrmEntity)
  }

  async append(argosReview: ArgosReviewType): Promise<void> {
    await this.repository.createQueryBuilder().insert().values(ArgosReviewOrmEntity.fromModel(argosReview)).orIgnore().execute()
  }

  async findByDedupeKey(dedupeKey: string): Promise<ArgosReviewType | undefined> {
    return (await this.repository.findOneBy({ dedupeKey }))?.toModel()
  }

  // Só o que passou por modelo consome limite; regra determinística é de graça.
  async findSpend(since: Date, budgetKey?: string): Promise<ArgosSpendType> {
    const query = this.repository
      .createQueryBuilder('review')
      .select('count(*)::int', 'reviews')
      .addSelect('coalesce(sum(review.cost_usd), 0)::float', 'knownCostUsd')
      .where("review.created_at >= :since AND review.provider <> 'deterministic'", { since })
    if (budgetKey) query.andWhere('review.budget_key = :budgetKey', { budgetKey })
    return (await query.getRawOne<ArgosSpendType>()) ?? { reviews: 0, knownCostUsd: 0 }
  }

  async findManySince(since: Date, limit: number): Promise<ArgosReviewType[]> {
    const argosReviewOrmEntities = await this.repository.find({ where: { createdAt: MoreThanOrEqual(since) }, order: { createdAt: 'DESC' }, take: limit })
    return argosReviewOrmEntities.map((argosReviewOrmEntity) => argosReviewOrmEntity.toModel())
  }
}

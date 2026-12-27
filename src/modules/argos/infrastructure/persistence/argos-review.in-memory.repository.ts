import { ArgosReviewRepositoryPort } from '../../domain/ports/argos-review.repository.port.js'
import type { ArgosReviewType, ArgosSpendType } from '../../domain/types/argos-review.type.js'

export class ArgosReviewInMemoryRepository extends ArgosReviewRepositoryPort {
  readonly reviews: ArgosReviewType[] = []

  async append(argosReview: ArgosReviewType): Promise<void> {
    if (!(await this.findByDedupeKey(argosReview.dedupeKey))) this.reviews.push(argosReview)
  }

  async findByDedupeKey(dedupeKey: string): Promise<ArgosReviewType | undefined> {
    return this.reviews.find((review) => review.dedupeKey === dedupeKey)
  }

  async findSpend(since: Date, budgetKey?: string): Promise<ArgosSpendType> {
    const spent = this.reviews.filter(
      (review) => review.createdAt >= since && review.provider !== 'deterministic' && (!budgetKey || review.budgetKey === budgetKey),
    )
    return { reviews: spent.length, knownCostUsd: spent.reduce((total, review) => total + (review.usage.costUsd ?? 0), 0) }
  }

  async findManySince(since: Date, limit: number): Promise<ArgosReviewType[]> {
    return this.reviews
      .filter((review) => review.createdAt >= since)
      .reverse()
      .slice(0, limit)
  }
}

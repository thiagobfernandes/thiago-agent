import type { ArgosReviewType, ArgosSpendType } from '../types/argos-review.type.js'

export abstract class ArgosReviewRepositoryPort {
  // A mesma avaliação (chave repetida) não é gravada duas vezes.
  abstract append(argosReview: ArgosReviewType): Promise<void>
  abstract findByDedupeKey(dedupeKey: string): Promise<ArgosReviewType | undefined>
  abstract findSpend(since: Date, budgetKey?: string): Promise<ArgosSpendType>
  abstract findManySince(since: Date, limit: number): Promise<ArgosReviewType[]>
}

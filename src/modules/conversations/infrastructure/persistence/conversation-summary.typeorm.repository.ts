import { Injectable } from '@nestjs/common'
import { Not, Repository } from 'typeorm'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import type { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { ConversationSummaryRepositoryPort, type SummaryClearTargetType } from '../../domain/ports/conversation-summary.repository.port.js'
import type { ConversationSummaryMarkerType, ConversationSummaryType } from '../../domain/types/conversation-summary.type.js'
import { ConversationSummaryOrmEntity } from './conversation-summary.orm-entity.js'

@Injectable()
export class ConversationSummaryTypeormRepository extends ConversationSummaryRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<ConversationSummaryOrmEntity> {
    return this.transactionalManager.manager.getRepository(ConversationSummaryOrmEntity)
  }

  async findMarker(conversationId: string): Promise<ConversationSummaryMarkerType | undefined> {
    const conversationSummaryOrmEntity = await this.repository.findOne({ where: { conversationId }, order: { toMessageAt: 'DESC' } })
    return conversationSummaryOrmEntity
      ? { toMessageId: conversationSummaryOrmEntity.toMessageId, toMessageAt: conversationSummaryOrmEntity.toMessageAt }
      : undefined
  }

  async findLatest(conversationId: string, account: MemoryAccountEnum, scope: string): Promise<ConversationSummaryType | undefined> {
    const conversationSummaryOrmEntity = await this.repository.findOne({
      where: { conversationId, account, scope, summary: Not('') },
      order: { toMessageAt: 'DESC' },
    })
    return conversationSummaryOrmEntity?.toModel()
  }

  async clear(ownerId: string, account: MemoryAccountEnum, scope: string, { ids, moments }: SummaryClearTargetType): Promise<number> {
    if (!ids.length && !moments.length) return 0
    const queryBuilder = this.repository
      .createQueryBuilder()
      .update()
      .set({ summary: '' })
      .where('owner_id = :ownerId AND account = :account AND scope = :scope', { ownerId, account, scope })
    const conditions = [
      ...(ids.length ? ['id IN (:...ids)'] : []),
      ...moments.map((_moment, index) => `(from_message_at <= :moment${index} AND to_message_at >= :moment${index})`),
    ]
    const momentParameters = Object.fromEntries(moments.map((moment, index) => ['moment' + index, moment]))
    const updateResult = await queryBuilder.andWhere(`(${conditions.join(' OR ')})`, { ids, ...momentParameters }).execute()
    return updateResult.affected ?? 0
  }

  // ON CONFLICT DO NOTHING: dois processos resumindo o mesmo intervalo gravam um só, e só quem gravou registra os fatos.
  async saveBatch(conversationSummaries: ConversationSummaryType[]): Promise<ConversationSummaryType[]> {
    if (!conversationSummaries.length) return []
    const insertResult = await this.repository
      .createQueryBuilder()
      .insert()
      .values(conversationSummaries.map((conversationSummary) => ConversationSummaryOrmEntity.fromModel(conversationSummary)))
      .orIgnore()
      .returning(['id'])
      .execute()
    const insertedIds = new Set((insertResult.raw as { id: string }[]).map((insertedRow) => insertedRow.id))
    return conversationSummaries.filter((conversationSummary) => insertedIds.has(conversationSummary.id))
  }
}

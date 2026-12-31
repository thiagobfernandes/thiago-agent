import { Injectable } from '@nestjs/common'
import { Brackets, Repository } from 'typeorm'
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { InboundEventStatusEnum } from '../../domain/enums/inbound-event-status.enum.js'
import { InboundEventRepositoryPort } from '../../domain/ports/inbound-event.repository.port.js'
import type { InboundEventKeyType, InboundEventType } from '../../domain/types/inbound-event.type.js'
import { InboundEventOrmEntity } from './inbound-event.orm-entity.js'

@Injectable()
export class InboundEventTypeormRepository extends InboundEventRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<InboundEventOrmEntity> {
    return this.transactionalManager.manager.getRepository(InboundEventOrmEntity)
  }

  // O índice único faz o segundo consumidor cair no ON CONFLICT DO NOTHING, sem erro e sem segunda linha.
  async claim(inboundEventKey: InboundEventKeyType, claimedBy: string): Promise<boolean> {
    const values = { ...inboundEventKey, status: InboundEventStatusEnum.PROCESSING, claimedBy, claimedAt: new Date() }
    const insertResult = await this.repository
      .createQueryBuilder()
      .insert()
      .values(values as QueryDeepPartialEntity<InboundEventOrmEntity>)
      .orIgnore()
      .returning(['id'])
      .execute()
    return insertResult.raw.length > 0
  }

  // UPDATE condicional: só um consumidor vence a corrida pela retomada.
  async takeOver(inboundEventKey: InboundEventKeyType, claimedBy: string, staleBefore: Date): Promise<boolean> {
    const updateResult = await this.buildKeyUpdate(inboundEventKey, { status: InboundEventStatusEnum.PROCESSING, claimedBy, claimedAt: new Date() })
      .andWhere(
        new Brackets((statusCondition) =>
          statusCondition
            .where('status = :failed', { failed: InboundEventStatusEnum.FAILED })
            .orWhere(
              new Brackets((staleCondition) =>
                staleCondition
                  .where('status = :processing', { processing: InboundEventStatusEnum.PROCESSING })
                  .andWhere(
                    new Brackets((owner) => owner.where('claimed_by <> :claimedBy', { claimedBy }).orWhere('claimed_at < :staleBefore', { staleBefore })),
                  ),
              ),
            ),
        ),
      )
      .execute()
    return (updateResult.affected ?? 0) > 0
  }

  async findOne(inboundEventKey: InboundEventKeyType): Promise<InboundEventType | undefined> {
    const inboundEventOrmEntity = await this.repository.findOneBy(inboundEventKey)
    return inboundEventOrmEntity?.toModel()
  }

  async recordRequest(inboundEventKey: InboundEventKeyType, requestMessageId: string): Promise<void> {
    await this.buildKeyUpdate(inboundEventKey, { requestMessageId }).execute()
  }

  async recordReply(inboundEventKey: InboundEventKeyType, replyMessageId: string, studioDemandId?: string): Promise<void> {
    await this.buildKeyUpdate(inboundEventKey, { replyMessageId, studioDemandId, status: InboundEventStatusEnum.REPLIED }).execute()
  }

  async markSent(inboundEventKey: InboundEventKeyType): Promise<void> {
    await this.buildKeyUpdate(inboundEventKey, { status: InboundEventStatusEnum.SENT }).execute()
  }

  async release(inboundEventKey: InboundEventKeyType): Promise<void> {
    await this.buildKeyUpdate(inboundEventKey, { status: InboundEventStatusEnum.FAILED })
      .andWhere('status = :processing', { processing: InboundEventStatusEnum.PROCESSING })
      .execute()
  }

  private buildKeyUpdate(inboundEventKey: InboundEventKeyType, changes: QueryDeepPartialEntity<InboundEventOrmEntity>) {
    return this.repository
      .createQueryBuilder()
      .update()
      .set(changes)
      .where('channel = :channel AND requester_id = :requesterId AND event_id = :eventId', inboundEventKey)
  }
}

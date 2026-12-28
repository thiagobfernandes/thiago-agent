import { Injectable } from '@nestjs/common'
import { Repository } from 'typeorm'
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js'
import { TransactionalManager } from '../../infrastructure/database/transactions/transactional-manager.js'
import { OutboxRepositoryPort } from '../application/ports/outbox.repository.port.js'
import { OutboxMessageEntity } from '../domain/outbox-message.entity.js'
import { OutboxStatusEnum } from '../domain/outbox-status.enum.js'
import { OutboxMessageOrmEntity } from './outbox-message.orm-entity.js'

@Injectable()
export class OutboxTypeormRepository extends OutboxRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<OutboxMessageOrmEntity> {
    return this.transactionalManager.manager.getRepository(OutboxMessageOrmEntity)
  }

  async enqueue(outboxMessageEntity: OutboxMessageEntity): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .insert()
      .values(OutboxMessageOrmEntity.fromModel(outboxMessageEntity) as QueryDeepPartialEntity<OutboxMessageOrmEntity>)
      .orIgnore()
      .execute()
  }

  async findLatestByKeyPrefix(keyPrefix: string): Promise<OutboxMessageEntity | undefined> {
    const outboxMessageOrmEntity = await this.repository
      .createQueryBuilder('msg')
      .where("msg.idempotency_key LIKE :pattern ESCAPE '\\'", { pattern: escapeLikePattern(keyPrefix) + '%' })
      .orderBy('msg.created_at', 'DESC')
      .addOrderBy('msg.id', 'DESC')
      .getOne()
    return outboxMessageOrmEntity?.toModel()
  }

  async findDue(now: Date, limit: number): Promise<OutboxMessageEntity[]> {
    // Reserva o lote por tempo limitado. Uma queda devolve as entregas à próxima varredura.
    return this.repository.manager.transaction(async (manager) => {
      const rows = await manager
        .getRepository(OutboxMessageOrmEntity)
        .createQueryBuilder('msg')
        .where('msg.status = :status AND msg.next_attempt_at <= :now', { status: OutboxStatusEnum.PENDING, now })
        .orderBy('msg.created_at', 'ASC')
        // Mesmo instante: a ordem alfabética do destino põe o tbfernandes antes do trello.
        .addOrderBy('msg.target', 'ASC')
        .addOrderBy('msg.id', 'ASC')
        .take(limit)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getMany()
      if (rows.length)
        await manager
          .getRepository(OutboxMessageOrmEntity)
          .createQueryBuilder()
          .update()
          .set({ nextAttemptAt: new Date(now.getTime() + 300000) })
          .whereInIds(rows.map((r) => r.id))
          .execute()
      return rows.map((row) => row.toModel())
    })
  }

  async save(outboxMessageEntity: OutboxMessageEntity): Promise<void> {
    await this.repository.save(OutboxMessageOrmEntity.fromModel(outboxMessageEntity))
  }
}

function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, (character) => '\\' + character)
}

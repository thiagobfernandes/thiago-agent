import { randomUUID } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { IsNull, MoreThan, Repository } from 'typeorm'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import type { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { MemoryFactRepositoryPort } from '../../domain/ports/memory-fact.repository.port.js'
import { MemoryFactRecordResultEnum, type CreateMemoryFactType, type MemoryFactType } from '../../domain/types/memory-fact.type.js'
import { MemoryFactOrmEntity } from './memory-fact.orm-entity.js'
import { decideFactRecord } from './memory-fact.rules.js'

@Injectable()
export class MemoryFactTypeormRepository extends MemoryFactRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<MemoryFactOrmEntity> {
    return this.transactionalManager.manager.getRepository(MemoryFactOrmEntity)
  }

  async findActive(ownerId: string, account: MemoryAccountEnum, scope: string, now: Date, limit: number): Promise<MemoryFactType[]> {
    const memoryFactOrmEntities = await this.repository.find({
      where: [
        { ownerId, account, scope, supersededAt: IsNull(), validUntil: IsNull() },
        { ownerId, account, scope, supersededAt: IsNull(), validUntil: MoreThan(now) },
      ],
      order: { recordedAt: 'DESC' },
      take: limit,
    })
    return memoryFactOrmEntities.map((memoryFactOrmEntity) => memoryFactOrmEntity.toModel())
  }

  async deleteSubject(ownerId: string, account: MemoryAccountEnum, scope: string, subject: string): Promise<MemoryFactType[]> {
    const memoryFactOrmEntities = await this.repository.find({ where: { ownerId, account, scope, subject } })
    if (memoryFactOrmEntities.length) await this.repository.delete({ ownerId, account, scope, subject })
    return memoryFactOrmEntities.map((memoryFactOrmEntity) => memoryFactOrmEntity.toModel())
  }

  // Trava a linha vigente do assunto para duas gravações simultâneas não decidirem sobre o mesmo estado.
  async record(createMemoryFact: CreateMemoryFactType): Promise<MemoryFactRecordResultEnum> {
    const { ownerId, account, scope, subject } = createMemoryFact
    const current = await this.repository.findOne({ where: { ownerId, account, scope, subject, supersededAt: IsNull() }, lock: { mode: 'pessimistic_write' } })
    const memoryFactRecordResult = decideFactRecord(current?.toModel(), createMemoryFact)
    if (memoryFactRecordResult !== MemoryFactRecordResultEnum.RECORDED) return memoryFactRecordResult
    const memoryFact: MemoryFactType = { ...createMemoryFact, id: randomUUID() }
    if (current) await this.repository.update({ id: current.id }, { supersededAt: memoryFact.recordedAt, supersededById: memoryFact.id })
    await this.repository.insert(MemoryFactOrmEntity.fromModel(memoryFact))
    return memoryFactRecordResult
  }
}

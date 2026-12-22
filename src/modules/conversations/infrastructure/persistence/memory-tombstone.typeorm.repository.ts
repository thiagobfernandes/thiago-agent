import { Injectable } from '@nestjs/common'
import { In, Repository } from 'typeorm'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import type { MemoryTombstoneKindEnum } from '../../domain/enums/memory-tombstone-kind.enum.js'
import { MemoryTombstoneRepositoryPort } from '../../domain/ports/memory-tombstone.repository.port.js'
import type { MemoryTombstoneType } from '../../domain/types/memory-tombstone.type.js'
import { MemoryTombstoneOrmEntity } from './memory-tombstone.orm-entity.js'

@Injectable()
export class MemoryTombstoneTypeormRepository extends MemoryTombstoneRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<MemoryTombstoneOrmEntity> {
    return this.transactionalManager.manager.getRepository(MemoryTombstoneOrmEntity)
  }

  async save(memoryTombstones: MemoryTombstoneType[]): Promise<void> {
    if (!memoryTombstones.length) return
    await this.repository
      .createQueryBuilder()
      .insert()
      .values(memoryTombstones.map((memoryTombstone) => MemoryTombstoneOrmEntity.fromModel(memoryTombstone)))
      .orIgnore()
      .execute()
  }

  async findFingerprints(ownerId: string, kind: MemoryTombstoneKindEnum, fingerprints: string[]): Promise<string[]> {
    if (!fingerprints.length) return []
    const memoryTombstoneOrmEntities = await this.repository.find({ where: { ownerId, kind, fingerprint: In(fingerprints) }, select: { fingerprint: true } })
    return memoryTombstoneOrmEntities.map((memoryTombstoneOrmEntity) => memoryTombstoneOrmEntity.fingerprint)
  }
}

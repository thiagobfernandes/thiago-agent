import { Injectable } from '@nestjs/common'
import { MoreThanOrEqual, Repository } from 'typeorm'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ArgosAdviceMemoryRepositoryPort } from '../../domain/ports/argos-advice-memory.repository.port.js'
import type { ArgosAdviceMemoryType } from '../../domain/types/argos-advice-memory.type.js'
import { ArgosAdviceMemoryOrmEntity } from './argos-advice-memory.orm-entity.js'

@Injectable()
export class ArgosAdviceMemoryTypeormRepository extends ArgosAdviceMemoryRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<ArgosAdviceMemoryOrmEntity> {
    return this.transactionalManager.manager.getRepository(ArgosAdviceMemoryOrmEntity)
  }

  async findLatest(projectId: string, questionHash: string, since: Date): Promise<ArgosAdviceMemoryType | undefined> {
    const argosAdviceMemoryOrmEntity = await this.repository.findOne({
      where: { projectId, questionHash, createdAt: MoreThanOrEqual(since) },
      order: { createdAt: 'DESC' },
    })
    return argosAdviceMemoryOrmEntity?.toModel()
  }

  async append(argosAdviceMemory: ArgosAdviceMemoryType): Promise<void> {
    await this.repository.insert(ArgosAdviceMemoryOrmEntity.fromModel(argosAdviceMemory))
  }
}

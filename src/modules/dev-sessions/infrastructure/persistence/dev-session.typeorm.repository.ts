import { Injectable } from '@nestjs/common'
import { Repository } from 'typeorm'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { DevSessionRepositoryPort } from '../../domain/ports/dev-session.repository.port.js'
import type { DevSessionChangesType, DevSessionType } from '../../domain/types/dev-session.type.js'
import { DevSessionOrmEntity } from './dev-session.orm-entity.js'

@Injectable()
export class DevSessionTypeormRepository extends DevSessionRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<DevSessionOrmEntity> {
    return this.transactionalManager.manager.getRepository(DevSessionOrmEntity)
  }

  async create(devSession: DevSessionType): Promise<void> {
    await this.repository.insert(DevSessionOrmEntity.fromModel(devSession))
  }

  async update(id: string, devSessionChanges: DevSessionChangesType): Promise<void> {
    await this.repository.update({ id }, { ...devSessionChanges, updatedAt: new Date() })
  }

  async findLatest(ownerId: string, projectSlug?: string): Promise<DevSessionType | undefined> {
    const devSessionOrmEntity = await this.repository.findOne({
      where: { ownerId, ...(projectSlug ? { projectSlug } : {}) },
      // "open" vem depois de "closed" no alfabeto: DESC põe a aberta na frente.
      order: { status: 'DESC', updatedAt: 'DESC' },
    })
    return devSessionOrmEntity?.toModel()
  }
}

import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../../shared/infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { IdeaEntity } from '../../domain/entities/idea.entity.js'
import { IdeaRepositoryPort } from '../../domain/ports/idea.repository.port.js'
import { IdeaFilterType } from '../../domain/types/idea-filter.type.js'
import { IdeaOrmEntity } from './idea.orm-entity.js'

@Injectable()
export class IdeaTypeormRepository extends BaseRepository<IdeaOrmEntity, IdeaEntity, IdeaFilterType> implements IdeaRepositoryPort {
  protected readonly resourceName = 'Idea'
  protected readonly resourceLabel = 'Ideia'

  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, IdeaOrmEntity)
  }

  // A restrição única (requester_id, number) barra dois registros simultâneos com o mesmo número.
  async findNextNumber(requesterId: string): Promise<number> {
    const lastNumber = await this.repository.maximum('number', { requesterId })
    return (lastNumber ?? 0) + 1
  }

  async findByNumber(requesterId: string, number: number): Promise<IdeaEntity> {
    return this.findOneByOrFail({ requesterId, number })
  }
}

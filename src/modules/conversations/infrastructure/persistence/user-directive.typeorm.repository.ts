import { randomUUID } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { In, IsNull, Repository } from 'typeorm'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import type { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { UserDirectiveRepositoryPort } from '../../domain/ports/user-directive.repository.port.js'
import type { CreateUserDirectiveType, UserDirectiveType } from '../../domain/types/user-directive.type.js'
import { UserDirectiveOrmEntity } from './user-directive.orm-entity.js'

@Injectable()
export class UserDirectiveTypeormRepository extends UserDirectiveRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<UserDirectiveOrmEntity> {
    return this.transactionalManager.manager.getRepository(UserDirectiveOrmEntity)
  }

  async findActive(ownerId: string, accounts: MemoryAccountEnum[], scopes: string[]): Promise<UserDirectiveType[]> {
    const userDirectiveOrmEntities = await this.repository.find({
      where: { ownerId, account: In(accounts), scope: In(scopes), supersededAt: IsNull() },
      order: { validFrom: 'DESC' },
    })
    return userDirectiveOrmEntities.map((userDirectiveOrmEntity) => userDirectiveOrmEntity.toModel())
  }

  async deleteSlot(ownerId: string, account: MemoryAccountEnum, scope: string, key: string): Promise<UserDirectiveType[]> {
    const userDirectiveOrmEntities = await this.repository.find({ where: { ownerId, account, scope, key } })
    if (userDirectiveOrmEntities.length) await this.repository.delete({ ownerId, account, scope, key })
    return userDirectiveOrmEntities.map((userDirectiveOrmEntity) => userDirectiveOrmEntity.toModel())
  }

  async replace(createUserDirective: CreateUserDirectiveType): Promise<UserDirectiveType> {
    const userDirective: UserDirectiveType = { ...createUserDirective, id: randomUUID() }
    const { ownerId, account, scope, key } = createUserDirective
    await this.repository.update(
      { ownerId, account, scope, key, supersededAt: IsNull() },
      { supersededAt: userDirective.validFrom, supersededById: userDirective.id },
    )
    await this.repository.insert(UserDirectiveOrmEntity.fromModel(userDirective))
    return userDirective
  }
}

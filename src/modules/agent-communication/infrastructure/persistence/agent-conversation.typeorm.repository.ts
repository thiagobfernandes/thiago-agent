import { Injectable } from '@nestjs/common'
import { Repository } from 'typeorm'
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { AgentConversationEntity } from '../../domain/entities/agent-conversation.entity.js'
import { AgentChannelProviderEnum } from '../../domain/enums/agent-channel-provider.enum.js'
import { AgentConversationRepositoryPort } from '../../domain/ports/agent-conversation.repository.port.js'
import { AgentConversationOrmEntity } from './agent-conversation.orm-entity.js'

@Injectable()
export class AgentConversationTypeormRepository extends AgentConversationRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<AgentConversationOrmEntity> {
    return this.transactionalManager.manager.getRepository(AgentConversationOrmEntity)
  }

  async findOneByThreadKey(provider: AgentChannelProviderEnum, threadKey: string): Promise<AgentConversationEntity | undefined> {
    const agentConversationOrmEntity = await this.repository.findOneBy({ provider, threadKey })
    return agentConversationOrmEntity?.toModel()
  }

  // A primeira thread vence: uma entrega repetida não troca a thread já usada.
  async save(agentConversationEntity: AgentConversationEntity): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .insert()
      .values(AgentConversationOrmEntity.fromModel(agentConversationEntity) as QueryDeepPartialEntity<AgentConversationOrmEntity>)
      .orIgnore()
      .execute()
  }
}

import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../infrastructure/database/transactions/transactional-manager.js'
import { AgentExecutionEventEntity } from '../../domain/agent-execution-event.entity.js'
import { AgentExecutionEventOrmEntity } from './agent-execution-event.orm-entity.js'

@Injectable()
export class AgentExecutionEventTypeormRepository extends BaseRepository<AgentExecutionEventOrmEntity, AgentExecutionEventEntity> {
  protected readonly resourceName = 'AgentExecutionEvent'
  protected readonly resourceLabel = 'Evento de execução de agente'

  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, AgentExecutionEventOrmEntity)
  }
}

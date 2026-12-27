import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../infrastructure/database/transactions/transactional-manager.js'
import { AgentExecutionRepositoryPort, AgentExecutionSignalType } from '../../application/ports/agent-execution.repository.port.js'
import { AgentExecutionEventEntity } from '../../domain/agent-execution-event.entity.js'
import { AgentExecutionFilterType } from '../../domain/agent-execution-filter.type.js'
import { AgentExecutionEntity } from '../../domain/agent-execution.entity.js'
import { AgentExecutionEventTypeormRepository } from './agent-execution-event.typeorm.repository.js'
import { AgentExecutionOrmEntity } from './agent-execution.orm-entity.js'

@Injectable()
export class AgentExecutionTypeormRepository
  extends BaseRepository<AgentExecutionOrmEntity, AgentExecutionEntity, AgentExecutionFilterType>
  implements AgentExecutionRepositoryPort
{
  protected readonly resourceName = 'AgentExecution'
  protected readonly resourceLabel = 'Execução de agente'

  constructor(
    transactionalManager: TransactionalManager,
    private readonly agentExecutionEventRepository: AgentExecutionEventTypeormRepository,
  ) {
    super(transactionalManager, AgentExecutionOrmEntity)
  }

  async appendEvent(agentExecutionEventEntity: AgentExecutionEventEntity): Promise<void> {
    await this.agentExecutionEventRepository.save(agentExecutionEventEntity)
  }

  async recordSignal(executionId: string, { heartbeatAt, progressAt }: AgentExecutionSignalType): Promise<void> {
    await this.repository.update({ id: executionId }, { lastHeartbeatAt: heartbeatAt, ...(progressAt ? { lastProgressAt: progressAt } : {}) })
  }
}

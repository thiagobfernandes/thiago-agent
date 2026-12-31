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

  async appendAction(id: string, action: ReturnType<typeof import('../../domain/activity.js').activity>) {
    // Independent connection so telemetry cannot roll back a workflow transaction.
    await this.repository.manager.dataSource.query(
      `WITH expired AS (DELETE FROM studio_actions WHERE seq IN (SELECT seq FROM studio_actions WHERE created_at<now()-interval '1 day' LIMIT 100))
 INSERT INTO studio_actions(execution_id,call_key,phase,details) SELECT $1::uuid,$2,$3,$4 FROM pg_advisory_xact_lock(hashtext($1::uuid::text)) ON CONFLICT DO NOTHING`,
      [id, action.call, action.phase, action.details],
    )
  }
  async appendEvent(agentExecutionEventEntity: AgentExecutionEventEntity): Promise<void> {
    await this.agentExecutionEventRepository.save(agentExecutionEventEntity)
  }

  async recordSignal(executionId: string, { heartbeatAt, progressAt }: AgentExecutionSignalType): Promise<void> {
    await this.repository.update({ id: executionId }, { lastHeartbeatAt: heartbeatAt, ...(progressAt ? { lastProgressAt: progressAt } : {}) })
  }
}

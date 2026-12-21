import { Injectable } from '@nestjs/common'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { AgentUsageLimitError } from '../../../../shared/agent-kit/domain/agent-usage-limit.error.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

export class TransientStepError extends Error {}
export class UncertainStepError extends Error {
  constructor() {
    super('Etapa com possível efeito externo interrompida. Confira o resultado antes de repetir.')
  }
}
type Update = Partial<TaskExecutionStateType>
@Injectable()
export class WorkflowJournal {
  constructor(private readonly database: TransactionalManager) {}

  async run(taskId: string, key: string, mayWrite: boolean, execute: () => Promise<Update>): Promise<Update> {
    const db = this.database.manager
    const args = [taskId, key]
    const claimed = await db.query('INSERT INTO workflow_steps(task_id,node_key) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING node_key', args)
    if (!claimed.length) {
      const [row] = await db.query('SELECT result FROM workflow_steps WHERE task_id=$1 AND node_key=$2', args)
      if (row?.result) return row.result
      if (mayWrite) throw new UncertainStepError()
    }
    let update: Update
    try {
      update = await execute()
    } catch (error) {
      // Limite de uso não é efeito externo incerto: libera a reserva para a etapa rodar de novo na retomada.
      if (error instanceof AgentUsageLimitError) {
        await db.query('DELETE FROM workflow_steps WHERE task_id=$1 AND node_key=$2 AND result IS NULL', args)
        throw error
      }
      const failure = error as { status?: number; code?: string }
      if (!mayWrite && (failure?.status === 429 || Number(failure?.status) >= 500 || ['EAI_AGAIN', 'ECONNRESET', 'ETIMEDOUT'].includes(failure?.code ?? '')))
        throw new TransientStepError('Integração temporariamente indisponível')
      throw error
    }
    const serialized = JSON.stringify(update)
    if (redactSecretText(serialized) !== serialized) throw Error('Etapa contém credencial. Saída descartada.')
    const [rows] = await db.query('UPDATE workflow_steps SET result=$3::jsonb WHERE task_id=$1 AND node_key=$2 AND result IS NULL RETURNING node_key', [
      ...args,
      serialized,
    ])
    if (!rows.length) throw Error('Etapa já gravada por outra execução')
    return update
  }
}

import { Injectable } from '@nestjs/common'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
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
      // A etapa terminou com erro (o processo está vivo): a reserva sai para a retomada rodar a etapa de novo.
      // Efeitos locais (arquivos do Developer) continuam no workspace e ele os encontra na próxima tentativa.
      await db.query('DELETE FROM workflow_steps WHERE task_id=$1 AND node_key=$2 AND result IS NULL', args)
      markFailedNode(error, key)
      const failure = error as { status?: number; code?: string }
      // Erro do próprio agente (limite de passos, orçamento, saída inválida) também tem status 500, mas não é integração.
      if (
        !mayWrite &&
        !(error instanceof DomainException) &&
        (failure?.status === 429 || Number(failure?.status) >= 500 || ['EAI_AGAIN', 'ECONNRESET', 'ETIMEDOUT'].includes(failure?.code ?? ''))
      )
        throw markFailedNode(new TransientStepError('Integração temporariamente indisponível'), key)
      throw error
    }
    // Texto que parece credencial (ex: um plano citando "TOKEN=") é mascarado em vez de descartar a etapa inteira.
    const serialized = JSON.stringify(redactStringValues(update))
    const [rows] = await db.query('UPDATE workflow_steps SET result=$3::jsonb WHERE task_id=$1 AND node_key=$2 AND result IS NULL RETURNING node_key', [
      ...args,
      serialized,
    ])
    if (!rows.length) throw Error('Etapa já gravada por outra execução')
    return JSON.parse(serialized) as Update
  }

  // Reserva sem resultado = etapa interrompida (o app caiu no meio). Na retomada ela roda de novo.
  async releaseUnfinished(taskId: string): Promise<void> {
    await this.database.manager.query('DELETE FROM workflow_steps WHERE task_id=$1 AND result IS NULL', [taskId])
  }

  async countReviewRounds(taskId: string): Promise<number> {
    const [row] = await this.database.manager.query(
      "SELECT count(*)::int AS total FROM workflow_steps WHERE task_id=$1 AND node_key LIKE 'reviewer:%' AND result IS NOT NULL",
      [taskId],
    )
    return Number(row?.total ?? 0)
  }

  // Revisão esgotada: a conclusão sai do diário para o loop de correção continuar com novas rodadas.
  async reopenReview(taskId: string): Promise<void> {
    await this.database.manager.query("DELETE FROM workflow_steps WHERE task_id=$1 AND (node_key LIKE 'finalizer:%' OR node_key LIKE 'documentation:%')", [
      taskId,
    ])
  }
}

const FAILED_NODE = Symbol('workflowFailedNode')

export function markFailedNode<ErrorType>(error: ErrorType, nodeKey: string): ErrorType {
  if (error && typeof error === 'object' && !(FAILED_NODE in error)) Object.defineProperty(error, FAILED_NODE, { value: nodeKey })
  return error
}

export function findFailedNode(error: unknown): string | undefined {
  return error && typeof error === 'object' ? ((error as Record<symbol, string | undefined>)[FAILED_NODE] ?? undefined) : undefined
}

function redactStringValues(value: unknown): unknown {
  if (typeof value === 'string') return redactSecretText(value)
  if (Array.isArray(value)) return value.map(redactStringValues)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([field, fieldValue]) => [field, redactStringValues(fieldValue)]))
  return value
}

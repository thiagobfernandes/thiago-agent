import { Injectable } from '@nestjs/common'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { TaskFailureActionEnum } from '../../domain/enums/task-failure-action.enum.js'
import { TaskFailureKindEnum } from '../../domain/enums/task-failure-kind.enum.js'

const FAILURE_MESSAGE_LIMIT = 500

export type RecordTaskFailurePropsType = {
  taskId: string
  nodeKey?: string
  kind: TaskFailureKindEnum
  action: TaskFailureActionEnum
  error: unknown
}

// Histórico de falhas por execução: conta as retentativas automáticas e mostra ao dono o que aconteceu.
// Mesmo acesso do WorkflowJournal (SQL direto no manager da transação corrente).
@Injectable()
export class TaskFailureLogService {
  constructor(private readonly database: TransactionalManager) {}

  async record(recordTaskFailureProps: RecordTaskFailurePropsType): Promise<void> {
    const { taskId, nodeKey, kind, action, error } = recordTaskFailureProps
    await this.database.manager.query('INSERT INTO task_failures(task_id,node_key,kind,action,message) VALUES ($1,$2,$3,$4,$5)', [
      taskId,
      nodeKey ?? null,
      kind,
      action,
      buildFailureMessage(error),
    ])
  }

  async countAutomaticRetries(taskId: string): Promise<number> {
    const [row] = await this.database.manager.query('SELECT count(*)::int AS total FROM task_failures WHERE task_id=$1 AND action=$2 AND resolved_at IS NULL', [
      taskId,
      TaskFailureActionEnum.AUTO_RETRY,
    ])
    return Number(row?.total ?? 0)
  }

  async countAll(taskId: string): Promise<number> {
    const [row] = await this.database.manager.query('SELECT count(*)::int AS total FROM task_failures WHERE task_id=$1', [taskId])
    return Number(row?.total ?? 0)
  }

  async countByKind(taskId: string, kind: TaskFailureKindEnum): Promise<number> {
    const [row] = await this.database.manager.query('SELECT count(*)::int AS total FROM task_failures WHERE task_id=$1 AND kind=$2', [taskId, kind])
    return Number(row?.total ?? 0)
  }

  async resolveAll(taskId: string): Promise<void> {
    await this.database.manager.query('UPDATE task_failures SET resolved_at=now() WHERE task_id=$1 AND resolved_at IS NULL', [taskId])
  }
}

function buildFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return redactSecretText(message).slice(0, FAILURE_MESSAGE_LIMIT)
}

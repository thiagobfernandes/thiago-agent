import { Injectable, Logger } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { UnitOfWorkPort } from '../../../application/ports/unit-of-work.port.js'
import { LogEventEnum } from '../../../observability/logger/log-event.enum.js'
import { AfterCommitCallbackType, TransactionContext } from './transaction-context.js'

@Injectable()
export class TypeormUnitOfWork extends UnitOfWorkPort {
  private readonly logger = new Logger(TypeormUnitOfWork.name)

  constructor(private readonly dataSource: DataSource) {
    super()
  }

  async run<Result>(work: () => Promise<Result>): Promise<Result> {
    if (TransactionContext.current()) {
      return work()
    }
    const afterCommitCallbacks: AfterCommitCallbackType[] = []
    const result = await this.dataSource.transaction((manager) => TransactionContext.run({ manager, afterCommitCallbacks }, work))
    await this.runAfterCommitCallbacks(afterCommitCallbacks)
    return result
  }

  async afterCommit(callback: AfterCommitCallbackType): Promise<void> {
    const transactionState = TransactionContext.current()
    if (transactionState) {
      transactionState.afterCommitCallbacks.push(callback)
      return
    }
    await callback()
  }

  /** O commit já aconteceu: falha num callback só é registrada, não desfaz nada nem interrompe os demais. */
  private async runAfterCommitCallbacks(afterCommitCallbacks: AfterCommitCallbackType[]): Promise<void> {
    for (const afterCommitCallback of afterCommitCallbacks) {
      try {
        await afterCommitCallback()
      } catch (error) {
        this.logger.error({ event: LogEventEnum.AFTER_COMMIT_FAILED, error })
      }
    }
  }
}

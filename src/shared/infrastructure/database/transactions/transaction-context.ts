import { AsyncLocalStorage } from 'node:async_hooks'
import type { EntityManager } from 'typeorm'

export type AfterCommitCallbackType = () => Promise<void> | void

export type TransactionStateType = {
  manager: EntityManager
  afterCommitCallbacks: AfterCommitCallbackType[]
}

const transactionStorage = new AsyncLocalStorage<TransactionStateType>()

export class TransactionContext {
  static run<Result>(transactionState: TransactionStateType, work: () => Promise<Result>): Promise<Result> {
    return transactionStorage.run(transactionState, work)
  }

  static current(): TransactionStateType | undefined {
    return transactionStorage.getStore()
  }
}

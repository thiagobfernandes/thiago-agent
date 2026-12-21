import { DataSource, EntityManager } from 'typeorm'
import { TransactionalManager } from './transactional-manager.js'
import { TypeormUnitOfWork } from './typeorm-unit-of-work.js'

const defaultManager = { name: 'default' } as unknown as EntityManager
const transactionManager = { name: 'transaction' } as unknown as EntityManager

function buildDataSource() {
  return {
    manager: defaultManager,
    transaction: vi.fn(async (work: (manager: EntityManager) => Promise<unknown>) => work(transactionManager)),
  }
}

function buildUnitOfWork(dataSource = buildDataSource()): TypeormUnitOfWork {
  return new TypeormUnitOfWork(dataSource as unknown as DataSource)
}

describe('TypeormUnitOfWork', () => {
  beforeEach(() => vi.spyOn(process.stderr, 'write').mockReturnValue(true))

  afterEach(() => vi.restoreAllMocks())

  it('should give repositories the transaction manager inside run and the default manager outside', async () => {
    const dataSource = buildDataSource()
    const typeormUnitOfWork = buildUnitOfWork(dataSource)
    const transactionalManager = new TransactionalManager(dataSource as unknown as DataSource)

    const managerInsideRun = await typeormUnitOfWork.run(async () => transactionalManager.manager)

    expect(managerInsideRun).toBe(transactionManager)
    expect(transactionalManager.manager).toBe(defaultManager)
  })

  it('should join the outer transaction when run is nested', async () => {
    const dataSource = buildDataSource()
    const typeormUnitOfWork = buildUnitOfWork(dataSource)

    await typeormUnitOfWork.run(() => typeormUnitOfWork.run(async () => 'inner'))

    expect(dataSource.transaction).toHaveBeenCalledTimes(1)
  })

  it('should run after-commit callbacks only after the transaction commits', async () => {
    const typeormUnitOfWork = buildUnitOfWork()
    const executionOrder: string[] = []

    await typeormUnitOfWork.run(async () => {
      await typeormUnitOfWork.afterCommit(() => {
        executionOrder.push('enqueue')
      })
      executionOrder.push('save')
    })

    expect(executionOrder).toEqual(['save', 'enqueue'])
  })

  it('should not run after-commit callbacks when the transaction rolls back', async () => {
    const typeormUnitOfWork = buildUnitOfWork()
    const afterCommitCallback = vi.fn()

    const runPromise = typeormUnitOfWork.run(async () => {
      await typeormUnitOfWork.afterCommit(afterCommitCallback)
      throw new Error('rollback')
    })

    await expect(runPromise).rejects.toThrow('rollback')
    expect(afterCommitCallback).not.toHaveBeenCalled()
  })

  it('should keep the result and run the remaining callbacks when one after-commit callback fails', async () => {
    const typeormUnitOfWork = buildUnitOfWork()
    const secondCallback = vi.fn()

    const result = await typeormUnitOfWork.run(async () => {
      await typeormUnitOfWork.afterCommit(() => {
        throw new Error('queue down')
      })
      await typeormUnitOfWork.afterCommit(secondCallback)
      return 'saved'
    })

    expect(result).toBe('saved')
    expect(secondCallback).toHaveBeenCalled()
  })

  it('should run the callback immediately when there is no transaction', async () => {
    const afterCommitCallback = vi.fn()

    await buildUnitOfWork().afterCommit(afterCommitCallback)

    expect(afterCommitCallback).toHaveBeenCalled()
  })
})

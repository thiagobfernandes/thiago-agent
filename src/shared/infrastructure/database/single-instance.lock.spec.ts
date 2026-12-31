import { acquireSingleInstanceLock, type LockClientType } from './single-instance.lock.js'

const database = { DB_HOST: 'localhost', DB_PORT: 5432, DB_USER: 'nous', DB_PASSWORD: 'x', DB_NAME: 'nous' }

function buildClient(answers: boolean[]) {
  const lockClient = {
    query: vi.fn(async () => ({ rows: [{ locked: answers.shift() ?? false }] })),
    end: vi.fn(async () => undefined),
  } satisfies LockClientType
  return lockClient
}

describe('acquireSingleInstanceLock', () => {
  it('should keep the connection open when the lock is free', async () => {
    const lockClient = buildClient([true])

    const lock = await acquireSingleInstanceLock({ database, timeoutMs: 0, connect: async () => lockClient })

    expect(lockClient.end).not.toHaveBeenCalled()
    await lock.release()
    expect(lockClient.end).toHaveBeenCalledOnce()
  })

  it('should refuse to start when another instance holds the lock past the timeout', async () => {
    const lockClient = buildClient([false])

    await expect(acquireSingleInstanceLock({ database, timeoutMs: 0, connect: async () => lockClient })).rejects.toThrow('Outra instância do NOUS')
    expect(lockClient.end).toHaveBeenCalledOnce()
  })

  it('should wait for the previous process to exit when it releases the lock in time', async () => {
    const lockClient = buildClient([false, true])

    await acquireSingleInstanceLock({ database, timeoutMs: 5000, connect: async () => lockClient })

    expect(lockClient.query).toHaveBeenCalledTimes(2)
  })
})

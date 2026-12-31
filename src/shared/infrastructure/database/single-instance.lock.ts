import type { DatabaseEnvironmentType } from '../schemas/database-environment.schema.js'

const RETRY_INTERVAL_MS = 1000
// O pacote pg não traz tipos (o TypeORM o carrega por dentro): importado pelo nome, com o contrato mínimo usado aqui.
const PG_MODULE = 'pg'

export type SingleInstanceLockType = { release: () => Promise<void> }

export type AcquireSingleInstanceLockPropsType = {
  database: Pick<DatabaseEnvironmentType, 'DB_HOST' | 'DB_PORT' | 'DB_USER' | 'DB_PASSWORD' | 'DB_NAME'>
  timeoutMs: number
  connect?: (database: AcquireSingleInstanceLockPropsType['database']) => Promise<LockClientType>
}

export type LockClientType = {
  query: (sql: string, values: unknown[]) => Promise<{ rows: { locked: boolean }[] }>
  end: () => Promise<void>
}

// Dois processos com o mesmo banco dividem a sessão do WhatsApp e a fila: um derruba a conexão do outro (status 440) e as
// mensagens se perdem. O advisory lock fica preso à conexão; se o processo morre, o Postgres o solta sozinho.
// A espera cobre o restart do pm2, em que o processo antigo ainda está saindo.
export async function acquireSingleInstanceLock({
  database,
  timeoutMs,
  connect = connectLockClient,
}: AcquireSingleInstanceLockPropsType): Promise<SingleInstanceLockType> {
  const lockClient = await connect(database)
  const deadline = Date.now() + timeoutMs
  while (!(await tryLock(lockClient, database.DB_NAME))) {
    if (Date.now() >= deadline) {
      await lockClient.end()
      throw new Error(`Outra instância do NOUS já está rodando com o banco ${database.DB_NAME}. Pare a outra (pm2 status / nest start) antes de subir esta.`)
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_INTERVAL_MS))
  }
  return { release: () => lockClient.end() }
}

async function tryLock(lockClient: LockClientType, databaseName: string): Promise<boolean> {
  const { rows } = await lockClient.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', ['nous:single-instance:' + databaseName])
  return rows[0]?.locked === true
}

async function connectLockClient(database: AcquireSingleInstanceLockPropsType['database']): Promise<LockClientType> {
  const { default: pg } = (await import(PG_MODULE)) as { default: { Client: new (config: object) => LockClientType & { connect: () => Promise<void> } } }
  const client = new pg.Client({
    host: database.DB_HOST,
    port: database.DB_PORT,
    user: database.DB_USER,
    password: database.DB_PASSWORD,
    database: database.DB_NAME,
    application_name: 'nous-single-instance',
  })
  await client.connect()
  return client
}

import { TypeOrmModuleOptions } from '@nestjs/typeorm'
import { DatabaseEnvironmentSchema } from '../schemas/database-environment.schema.js'
import { createEnvironment } from './environment.configuration.js'

export function createDatabaseConfiguration(): TypeOrmModuleOptions {
  const environment = createEnvironment(DatabaseEnvironmentSchema)
  return {
    type: 'postgres',
    host: environment.DB_HOST,
    port: environment.DB_PORT,
    username: environment.DB_USER,
    password: environment.DB_PASSWORD,
    database: environment.DB_NAME,
    synchronize: environment.DB_SYNCHRONIZE,
    autoLoadEntities: true,
  }
}

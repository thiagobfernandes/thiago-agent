import { QueueOptions } from 'bullmq'
import { RedisEnvironmentSchema } from '../schemas/redis-environment.schema.js'
import { createEnvironment } from './environment.configuration.js'

export function createQueueConfiguration(): QueueOptions {
  const environment = createEnvironment(RedisEnvironmentSchema)
  return {
    connection: {
      host: environment.REDIS_HOST,
      port: environment.REDIS_PORT,
      password: environment.REDIS_PASSWORD || undefined,
    },
  }
}

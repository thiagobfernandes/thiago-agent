import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify'
import qs from 'qs'
import { createEnvironment } from './shared/infrastructure/configuration/environment.configuration.js'
import { acquireSingleInstanceLock } from './shared/infrastructure/database/single-instance.lock.js'
import { AppEnvironmentSchema } from './shared/infrastructure/schemas/app-environment.schema.js'
import { DatabaseEnvironmentSchema } from './shared/infrastructure/schemas/database-environment.schema.js'
import { StructuredLoggerService } from './shared/observability/logger/structured-logger.service.js'
import { AppModule, ObserveInstrument } from './app.module.js'

async function bootstrap(): Promise<void> {
  const environment = createEnvironment(AppEnvironmentSchema)
  // Antes de qualquer módulo: o WhatsApp e a fila só podem ser abertos por um processo.
  if (environment.APP_SINGLE_INSTANCE_LOCK)
    await acquireSingleInstanceLock({ database: createEnvironment(DatabaseEnvironmentSchema), timeoutMs: environment.APP_SINGLE_INSTANCE_WAIT_MS })
  // qs: query strings aninhadas (?filter[status]=RUNNING) para as listagens paginadas.
  // rawBody: necessário para validar assinaturas de webhooks (ex: WhatsApp).
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ routerOptions: { querystringParser: (querystring) => qs.parse(querystring) } }),
    {
      rawBody: true,
      bufferLogs: true,
      instrument: ObserveInstrument,
    },
  )
  app.useLogger(app.get(StructuredLoggerService))
  app.enableShutdownHooks()
  await app.listen(environment.PORT, '0.0.0.0')
}
await bootstrap()

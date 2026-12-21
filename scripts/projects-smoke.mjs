import { Test } from '@nestjs/testing'
import { DataSource } from 'typeorm'
import { BullRegistrar, getQueueToken } from '@nestjs/bullmq'
import assert from 'node:assert/strict'
Object.assign(process.env, {
  TRELLO_ENABLED: 'false',
  SLACK_ENABLED: 'false',
  WHATSAPP_ENABLED: 'false',
  OUTBOX_WORKER_ENABLED: 'false',
  PROJECT_DAILY_ENABLED: 'false',
  PROJECT_WEEKLY_REPORT_ENABLED: 'false',
  PROJECT_BLOCKER_ALERTS_ENABLED: 'false',
  OBSERVE_APP_KEY: '',
  OBSERVE_APP_SECRET: '',
})
const { AppModule } = await import('../dist/app.module.js')
const { AtlasService } = await import('../dist/modules/project-management/index.js')
const { OutboxHandlerRegistry } = await import('../dist/shared/outbox/index.js')
const builder = Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(DataSource)
  .useValue({ manager: {}, getRepository: () => ({}), entityMetadatas: [], options: { type: 'postgres' } })
  .overrideProvider(BullRegistrar)
  .useValue({})
for (const queue of ['integration-outbox', 'project-reports', 'task-execution']) builder.overrideProvider(getQueueToken(queue)).useValue({})
const app = await builder.compile()
await app.init()
const registry = app.get(OutboxHandlerRegistry)
try {
  assert.ok(app.get(AtlasService))
  for (const target of ['trello', 'slack', 'tbfernandes', 'task-queue', 'owner']) assert.ok(registry.find(target), target)
  console.log('Nest iniciou com integrações externas desligadas e cinco handlers registrados. PostgreSQL e filas simulados.')
} finally {
  await app.close()
}

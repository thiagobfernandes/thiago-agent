import { Module } from '@nestjs/common'
import { createObserveModule } from '@nestjs/observe'
import { ConversationsModule } from './modules/conversations/index.js'
import { OrchestrationModule } from './modules/orchestration/index.js'
import { ExecutionHealthModule } from './modules/execution-health/index.js'
import { ProjectManagementModule } from './modules/project-management/index.js'
import { StudioModule } from './modules/studio/index.js'
import { TasksModule } from './modules/tasks/index.js'
import { WhatsAppModule } from './modules/whatsapp/index.js'
import { InfrastructureModule } from './shared/infrastructure/modules/infrastructure.module.js'

export const { ObserveModule, ObserveInstrument } = createObserveModule()

@Module({
  imports: [
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'thiago-agent',
    }),
    InfrastructureModule.register(),
    TasksModule,
    ConversationsModule,
    WhatsAppModule,
    OrchestrationModule,
    ProjectManagementModule,
    ExecutionHealthModule,
    StudioModule,
  ],
})
export class AppModule {}

import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { OutboxModule } from '../../shared/outbox/index.js'
import { ProjectManagementModule } from '../project-management/index.js'
import { TasksModule } from '../tasks/index.js'
import { ExecutionDiagnosticsService } from './application/services/execution-diagnostics.service.js'
import { ExecutionWatchdogService } from './application/services/execution-watchdog.service.js'
import { ExecutionHealthRepositoryPort } from './domain/ports/execution-health.repository.port.js'
import { ExecutionHealthTypeormRepository } from './infrastructure/persistence/execution-health.typeorm.repository.js'
import { ExecutionRecoveryOrmEntity } from './infrastructure/persistence/execution-recovery.orm-entity.js'
import { EXECUTION_WATCHDOG_QUEUE, ExecutionWatchdogProcessor } from './infrastructure/queue/execution-watchdog.processor.js'

@Module({
  imports: [
    TypeOrmModule.forFeature([ExecutionRecoveryOrmEntity]),
    BullModule.registerQueue({ name: EXECUTION_WATCHDOG_QUEUE }),
    OutboxModule,
    ProjectManagementModule,
    TasksModule,
  ],
  providers: [
    ExecutionWatchdogService,
    ExecutionDiagnosticsService,
    ExecutionWatchdogProcessor,
    { provide: ExecutionHealthRepositoryPort, useClass: ExecutionHealthTypeormRepository },
  ],
  exports: [ExecutionDiagnosticsService],
})
export class ExecutionHealthModule {}

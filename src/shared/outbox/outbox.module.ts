import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { OutboxRepositoryPort } from './application/ports/outbox.repository.port.js'
import { OutboxTriggerPort } from './application/ports/outbox-trigger.port.js'
import { OutboxDispatcherService } from './application/services/outbox-dispatcher.service.js'
import { OutboxHandlerRegistry } from './application/services/outbox-handler.registry.js'
import { OutboxService } from './application/services/outbox.service.js'
import { OutboxMessageOrmEntity } from './infrastructure/outbox-message.orm-entity.js'
import { OutboxProcessor } from './infrastructure/outbox.processor.js'
import { OUTBOX_QUEUE_NAME } from './infrastructure/outbox-queue.constant.js'
import { OutboxTriggerBullmqAdapter } from './infrastructure/outbox-trigger.bullmq.adapter.js'
import { OutboxTypeormRepository } from './infrastructure/outbox.typeorm.repository.js'

// Transactional outbox do kernel: entrega efeitos externos (Trello, Slack, tbfernandes) com retentativa e idempotência.
@Module({
  imports: [TypeOrmModule.forFeature([OutboxMessageOrmEntity]), BullModule.registerQueue({ name: OUTBOX_QUEUE_NAME })],
  providers: [
    OutboxService,
    OutboxDispatcherService,
    OutboxHandlerRegistry,
    OutboxProcessor,
    { provide: OutboxRepositoryPort, useClass: OutboxTypeormRepository },
    { provide: OutboxTriggerPort, useClass: OutboxTriggerBullmqAdapter },
  ],
  exports: [OutboxService, OutboxHandlerRegistry, OutboxDispatcherService],
})
export class OutboxModule {}

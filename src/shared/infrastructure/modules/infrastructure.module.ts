import { BullModule } from '@nestjs/bullmq'
import { DynamicModule, Module, StandardSchemaValidationPipe } from '@nestjs/common'
import { APP_FILTER, APP_PIPE } from '@nestjs/core'
import { TypeOrmModule } from '@nestjs/typeorm'
import { UnitOfWorkPort } from '../../application/ports/unit-of-work.port.js'
import { ObservabilityModule } from '../../observability/observability.module.js'
import { DomainExceptionFilter } from '../../presentation/http/filters/domain-exception.filter.js'
import { createDatabaseConfiguration } from '../configuration/database.configuration.js'
import { createQueueConfiguration } from '../configuration/queue.configuration.js'
import { TransactionalManager } from '../database/transactions/transactional-manager.js'
import { TypeormUnitOfWork } from '../database/transactions/typeorm-unit-of-work.js'

@Module({})
export class InfrastructureModule {
  static register(): DynamicModule {
    return {
      module: InfrastructureModule,
      global: true,
      imports: [
        ObservabilityModule,
        TypeOrmModule.forRootAsync({ useFactory: createDatabaseConfiguration }),
        BullModule.forRootAsync({ useFactory: createQueueConfiguration }),
      ],
      providers: [
        TransactionalManager,
        { provide: UnitOfWorkPort, useClass: TypeormUnitOfWork },
        { provide: APP_FILTER, useClass: DomainExceptionFilter },
        { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
      ],
      exports: [ObservabilityModule, TransactionalManager, UnitOfWorkPort],
    }
  }
}

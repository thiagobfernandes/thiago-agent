import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { createEnvironment } from '../../shared/infrastructure/configuration/environment.configuration.js'
import { OutboxModule } from '../../shared/outbox/index.js'
import { AgentsModule, ArgosAgent } from '../agents/index.js'
import { ArgosAdvisorService } from './application/services/argos-advisor.service.js'
import { ArgosService } from './application/services/argos.service.js'
import { ArgosProviderEnum } from './domain/enums/argos-provider.enum.js'
import { ArgosReviewRepositoryPort } from './domain/ports/argos-review.repository.port.js'
import { ReviewProviderPort } from './domain/ports/review-provider.port.js'
import { ArgosEnvironmentSchema } from './infrastructure/argos-environment.schema.js'
import { ArgosReviewOrmEntity } from './infrastructure/persistence/argos-review.orm-entity.js'
import { ArgosReviewTypeormRepository } from './infrastructure/persistence/argos-review.typeorm.repository.js'
import { AgentReviewProvider } from './infrastructure/providers/agent.review-provider.js'

@Module({
  imports: [TypeOrmModule.forFeature([ArgosReviewOrmEntity]), OutboxModule, AgentsModule],
  providers: [
    ArgosService,
    ArgosAdvisorService,
    { provide: ArgosReviewRepositoryPort, useClass: ArgosReviewTypeormRepository },
    {
      provide: ReviewProviderPort,
      inject: [ArgosAgent],
      // Determinístico = nenhum provedor: as regras já rodam sempre, antes de qualquer modelo.
      useFactory: (argosAgent: ArgosAgent) => {
        const { ARGOS_PROVIDER, ARGOS_MODEL } = createEnvironment(ArgosEnvironmentSchema)
        return ARGOS_PROVIDER === ArgosProviderEnum.DETERMINISTIC ? undefined : new AgentReviewProvider(ARGOS_PROVIDER, argosAgent, ARGOS_MODEL)
      },
    },
  ],
  exports: [ArgosService, ArgosAdvisorService],
})
export class ArgosModule {}

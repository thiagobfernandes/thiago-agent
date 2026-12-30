import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CarryOverDailyPlanUseCase } from './application/use-cases/carry-over-daily-plan.use-case.js'
import { CompleteDailyPlanItemUseCase } from './application/use-cases/complete-daily-plan-item.use-case.js'
import { CreateDailyPlanUseCase } from './application/use-cases/create-daily-plan.use-case.js'
import { FindDailyPlanUseCase } from './application/use-cases/find-daily-plan.use-case.js'
import { DailyPlanItemRepositoryPort } from './domain/ports/daily-plan-item.repository.port.js'
import { DailyPlanItemOrmEntity } from './infrastructure/persistence/daily-plan-item.orm-entity.js'
import { DailyPlanItemTypeormRepository } from './infrastructure/persistence/daily-plan-item.typeorm.repository.js'

const useCases = [CreateDailyPlanUseCase, FindDailyPlanUseCase, CompleteDailyPlanItemUseCase, CarryOverDailyPlanUseCase]

@Module({
  imports: [TypeOrmModule.forFeature([DailyPlanItemOrmEntity])],
  providers: [...useCases, { provide: DailyPlanItemRepositoryPort, useClass: DailyPlanItemTypeormRepository }],
  exports: [...useCases],
})
export class DailyPlanningModule {}

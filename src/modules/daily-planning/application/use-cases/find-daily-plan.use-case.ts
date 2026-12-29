import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { DailyPlanItemRepositoryPort } from '../../domain/ports/daily-plan-item.repository.port.js'
import { toPlanDate } from '../../domain/plan-date.js'
import { DailyPlanOutputDTO } from '../dtos/daily-plan-output.dto.js'
import { FindDailyPlanDTO } from '../dtos/find-daily-plan.dto.js'

@Injectable()
export class FindDailyPlanUseCase implements UseCasePort<FindDailyPlanDTO, DailyPlanOutputDTO> {
  constructor(private readonly dailyPlanItemRepository: DailyPlanItemRepositoryPort) {}

  async execute({ requesterId, referenceDate = new Date() }: FindDailyPlanDTO): Promise<DailyPlanOutputDTO> {
    const planDate = toPlanDate(referenceDate)
    return DailyPlanOutputDTO.fromEntities(planDate, await this.dailyPlanItemRepository.findAllByPlanDate(requesterId, planDate))
  }
}

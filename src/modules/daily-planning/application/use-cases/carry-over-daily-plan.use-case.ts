import { Injectable } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { DailyPlanItemRepositoryPort } from '../../domain/ports/daily-plan-item.repository.port.js'
import { nextPlanDate, toPlanDate } from '../../domain/plan-date.js'
import { CarryOverDailyPlanDTO } from '../dtos/carry-over-daily-plan.dto.js'
import { CarryOverDailyPlanOutputDTO } from '../dtos/carry-over-daily-plan-output.dto.js'
import { DailyPlanOutputDTO } from '../dtos/daily-plan-output.dto.js'

/** Leva os itens pendentes de hoje para o fim do plano de amanhã; os feitos ficam em hoje. */
@Injectable()
export class CarryOverDailyPlanUseCase implements UseCasePort<CarryOverDailyPlanDTO, CarryOverDailyPlanOutputDTO> {
  constructor(
    private readonly dailyPlanItemRepository: DailyPlanItemRepositoryPort,
    private readonly unitOfWork: UnitOfWorkPort,
  ) {}

  async execute({ requesterId, referenceDate = new Date() }: CarryOverDailyPlanDTO): Promise<CarryOverDailyPlanOutputDTO> {
    const today = toPlanDate(referenceDate)
    const tomorrow = nextPlanDate(today)
    return this.unitOfWork.run(async () => {
      const pendingItems = (await this.dailyPlanItemRepository.findAllByPlanDate(requesterId, today)).filter((item) => !item.isDone())
      const tomorrowItems = await this.dailyPlanItemRepository.findAllByPlanDate(requesterId, tomorrow)
      const lastPosition = tomorrowItems.at(-1)?.position ?? 0
      for (const [index, pendingItem] of pendingItems.entries()) {
        pendingItem.moveTo(tomorrow, lastPosition + index + 1)
        await this.dailyPlanItemRepository.save(pendingItem)
      }
      return CarryOverDailyPlanOutputDTO.from(pendingItems.length, DailyPlanOutputDTO.fromEntities(tomorrow, [...tomorrowItems, ...pendingItems]))
    })
  }
}

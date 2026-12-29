import { Injectable } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { DailyPlanItemEntity } from '../../domain/entities/daily-plan-item.entity.js'
import { DailyPlanItemRepositoryPort } from '../../domain/ports/daily-plan-item.repository.port.js'
import { toPlanDate } from '../../domain/plan-date.js'
import { CreateDailyPlanDTO } from '../dtos/create-daily-plan.dto.js'
import { DailyPlanOutputDTO } from '../dtos/daily-plan-output.dto.js'

/** Acrescenta os itens ao plano de hoje, depois dos que já estão lá, e devolve o plano inteiro. */
@Injectable()
export class CreateDailyPlanUseCase implements UseCasePort<CreateDailyPlanDTO, DailyPlanOutputDTO> {
  constructor(
    private readonly dailyPlanItemRepository: DailyPlanItemRepositoryPort,
    private readonly unitOfWork: UnitOfWorkPort,
  ) {}

  async execute({ requesterId, items, referenceDate = new Date() }: CreateDailyPlanDTO): Promise<DailyPlanOutputDTO> {
    const texts = items.map((text) => text.trim()).filter(Boolean)
    if (texts.length === 0) {
      throw new DomainException('create-daily-plan', 'invalid payload', 'at least one item is required', ExceptionStatusEnum.BAD_REQUEST)
    }
    const planDate = toPlanDate(referenceDate)
    return this.unitOfWork.run(async () => {
      const plannedItems = await this.dailyPlanItemRepository.findAllByPlanDate(requesterId, planDate)
      const lastPosition = plannedItems.at(-1)?.position ?? 0
      const createdItems: DailyPlanItemEntity[] = []
      for (const [index, text] of texts.entries()) {
        createdItems.push(
          await this.dailyPlanItemRepository.save(DailyPlanItemEntity.create({ requesterId, planDate, text, position: lastPosition + index + 1 })),
        )
      }
      return DailyPlanOutputDTO.fromEntities(planDate, [...plannedItems, ...createdItems])
    })
  }
}

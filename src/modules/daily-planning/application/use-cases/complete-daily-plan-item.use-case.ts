import { Injectable } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { DailyPlanItemRepositoryPort } from '../../domain/ports/daily-plan-item.repository.port.js'
import { toPlanDate } from '../../domain/plan-date.js'
import { CompleteDailyPlanItemDTO } from '../dtos/complete-daily-plan-item.dto.js'
import { DailyPlanOutputDTO } from '../dtos/daily-plan-output.dto.js'

/** Marca como feitos os itens de hoje pelos números da lista. Um número inexistente cancela a operação inteira. */
@Injectable()
export class CompleteDailyPlanItemUseCase implements UseCasePort<CompleteDailyPlanItemDTO, DailyPlanOutputDTO> {
  constructor(
    private readonly dailyPlanItemRepository: DailyPlanItemRepositoryPort,
    private readonly unitOfWork: UnitOfWorkPort,
  ) {}

  async execute({ requesterId, positions, referenceDate = new Date() }: CompleteDailyPlanItemDTO): Promise<DailyPlanOutputDTO> {
    if (positions.length === 0) {
      throw new DomainException('complete-daily-plan-item', 'invalid payload', 'at least one position is required', ExceptionStatusEnum.BAD_REQUEST)
    }
    const planDate = toPlanDate(referenceDate)
    return this.unitOfWork.run(async () => {
      const plannedItems = await this.dailyPlanItemRepository.findAllByPlanDate(requesterId, planDate)
      const missingPositions = positions.filter((position) => !plannedItems.some((plannedItem) => plannedItem.position === position))
      if (missingPositions.length > 0) {
        throw new DomainException(
          'complete-daily-plan-item',
          'Item do plano não encontrado',
          `positions ${missingPositions.join(', ')} not found`,
          ExceptionStatusEnum.NOT_FOUND,
        )
      }
      for (const plannedItem of plannedItems.filter((item) => positions.includes(item.position))) {
        plannedItem.complete()
        await this.dailyPlanItemRepository.save(plannedItem)
      }
      return DailyPlanOutputDTO.fromEntities(planDate, plannedItems)
    })
  }
}

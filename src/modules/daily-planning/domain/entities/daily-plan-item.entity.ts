import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { DailyPlanItemStatusEnum } from '../enums/daily-plan-item-status.enum.js'

export type DailyPlanItemPropsType = {
  id: string
  requesterId: string
  planDate: string
  text: string
  position: number
  status: DailyPlanItemStatusEnum
  createdAt: Date
  updatedAt: Date
}

export type CreateDailyPlanItemPropsType = Pick<DailyPlanItemPropsType, 'requesterId' | 'planDate' | 'text' | 'position'>

// As mensagens de erro nunca levam o texto do item: o plano do dia é dado pessoal.
export class DailyPlanItemEntity extends BaseEntity<DailyPlanItemPropsType> {
  private constructor(dailyPlanItemProps: DailyPlanItemPropsType) {
    super(dailyPlanItemProps)
  }

  static create(createDailyPlanItemProps: CreateDailyPlanItemPropsType): DailyPlanItemEntity {
    const { requesterId, planDate, text, position } = createDailyPlanItemProps
    if (!requesterId.trim() || !text.trim()) {
      throw new DomainException('create-daily-plan-item', 'invalid daily plan item', 'requesterId and text required', ExceptionStatusEnum.BAD_REQUEST)
    }
    DailyPlanItemEntity.validatePosition('create-daily-plan-item', position)
    const now = new Date()
    return new DailyPlanItemEntity({
      id: randomUUID(),
      requesterId,
      planDate,
      text: text.trim(),
      position,
      status: DailyPlanItemStatusEnum.PENDING,
      createdAt: now,
      updatedAt: now,
    })
  }

  static restore(dailyPlanItemProps: DailyPlanItemPropsType): DailyPlanItemEntity {
    return new DailyPlanItemEntity({ ...dailyPlanItemProps })
  }

  get requesterId(): string {
    return this.props.requesterId
  }

  get planDate(): string {
    return this.props.planDate
  }

  get text(): string {
    return this.props.text
  }

  get position(): number {
    return this.props.position
  }

  get status(): DailyPlanItemStatusEnum {
    return this.props.status
  }

  get updatedAt(): Date {
    return this.props.updatedAt
  }

  isDone(): boolean {
    return this.props.status === DailyPlanItemStatusEnum.DONE
  }

  /** Idempotente: marcar de novo um item feito não muda nada. */
  complete(): void {
    if (this.isDone()) return
    this.props.status = DailyPlanItemStatusEnum.DONE
    this.props.updatedAt = new Date()
  }

  /** Leva o item pendente para outra data, na posição informada. Item feito fica no dia em que foi feito. */
  moveTo(planDate: string, position: number): void {
    if (this.isDone()) {
      throw new DomainException(
        'move-daily-plan-item',
        'invalid status',
        `daily plan item ${this.props.id} is ${this.props.status}`,
        ExceptionStatusEnum.CONFLICT,
      )
    }
    DailyPlanItemEntity.validatePosition('move-daily-plan-item', position)
    this.props.planDate = planDate
    this.props.position = position
    this.props.updatedAt = new Date()
  }

  private static validatePosition(operation: string, position: number): void {
    if (!Number.isInteger(position) || position < 1) {
      throw new DomainException(operation, 'invalid daily plan item', 'position must be a positive integer', ExceptionStatusEnum.BAD_REQUEST)
    }
  }
}

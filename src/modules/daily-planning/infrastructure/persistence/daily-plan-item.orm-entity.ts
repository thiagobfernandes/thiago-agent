import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { DailyPlanItemEntity } from '../../domain/entities/daily-plan-item.entity.js'
import { DailyPlanItemStatusEnum } from '../../domain/enums/daily-plan-item-status.enum.js'

@Entity('daily_plan_items')
@Index('idx_daily_plan_items_requester_id_plan_date', ['requesterId', 'planDate'])
export class DailyPlanItemOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'text', name: 'requester_id' })
  requesterId: string

  // 'YYYY-MM-DD' no fuso de São Paulo, guardado como texto para não sofrer conversão de fuso do driver.
  @Column({ type: 'varchar', length: 10, name: 'plan_date' })
  planDate: string

  @Column({ type: 'text', name: 'text' })
  text: string

  @Column({ type: 'int', name: 'position' })
  position: number

  @Column({ type: 'varchar', length: 16, name: 'status' })
  status: DailyPlanItemStatusEnum

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date

  static fromModel(dailyPlanItemEntity: DailyPlanItemEntity): DailyPlanItemOrmEntity {
    const dailyPlanItemProps = dailyPlanItemEntity.toProps()
    const dailyPlanItemOrmEntity = new DailyPlanItemOrmEntity()
    dailyPlanItemOrmEntity.id = dailyPlanItemProps.id
    dailyPlanItemOrmEntity.requesterId = dailyPlanItemProps.requesterId
    dailyPlanItemOrmEntity.planDate = dailyPlanItemProps.planDate
    dailyPlanItemOrmEntity.text = dailyPlanItemProps.text
    dailyPlanItemOrmEntity.position = dailyPlanItemProps.position
    dailyPlanItemOrmEntity.status = dailyPlanItemProps.status
    dailyPlanItemOrmEntity.createdAt = dailyPlanItemProps.createdAt
    dailyPlanItemOrmEntity.updatedAt = dailyPlanItemProps.updatedAt
    return dailyPlanItemOrmEntity
  }

  toModel(): DailyPlanItemEntity {
    return DailyPlanItemEntity.restore({
      id: this.id,
      requesterId: this.requesterId,
      planDate: this.planDate,
      text: this.text,
      position: this.position,
      status: this.status,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    })
  }
}

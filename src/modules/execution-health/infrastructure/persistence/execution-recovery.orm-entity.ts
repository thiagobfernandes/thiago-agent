import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { ExecutionRecoveryActionEnum } from '../../domain/enums/execution-recovery-action.enum.js'

@Entity('execution_recoveries')
@Index('idx_execution_recoveries_execution_task_id_action_attempt', ['executionTaskId', 'action', 'attempt'], { unique: true })
@Index('idx_execution_recoveries_created_at', ['createdAt'])
export class ExecutionRecoveryOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'uuid', name: 'execution_task_id' })
  executionTaskId: string

  @Column({ type: 'uuid', name: 'project_task_id', nullable: true })
  projectTaskId: string | null

  @Column({ type: 'text', name: 'action' })
  action: ExecutionRecoveryActionEnum

  @Column({ type: 'int', name: 'attempt' })
  attempt: number

  @Column({ type: 'text', name: 'reason' })
  reason: string

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date
}

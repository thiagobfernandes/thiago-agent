import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import type { MachineOperationStatusEnum } from '../../domain/enums/machine-operation-status.enum.js'
import type { MachineOperationType } from '../../domain/types/machine-operation.type.js'

@Entity('machine_operations')
@Index('idx_machine_operations_dedupe_key', ['dedupeKey'], { unique: true })
@Index('idx_machine_operations_project_task_id_commands_hash', ['projectTaskId', 'commandsHash'])
@Index('idx_machine_operations_execution_task_id', ['executionTaskId'])
@Index('idx_machine_operations_requester_id_created_at', ['requesterId', 'createdAt'])
export class MachineOperationOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'text', name: 'dedupe_key' })
  dedupeKey: string

  @Column({ type: 'text', name: 'requester_id', nullable: true })
  requesterId: string | null

  @Column({ type: 'uuid', name: 'project_task_id', nullable: true })
  projectTaskId: string | null

  @Column({ type: 'uuid', name: 'execution_task_id', nullable: true })
  executionTaskId: string | null

  @Column({ type: 'text', name: 'requested_by' })
  requestedBy: string

  @Column({ type: 'text', name: 'reason' })
  reason: string

  @Column({ type: 'jsonb', name: 'commands' })
  commands: string[]

  @Column({ type: 'text', name: 'commands_hash', nullable: true })
  commandsHash: string | null

  @Column({ type: 'text', name: 'status' })
  status: MachineOperationStatusEnum

  @Column({ type: 'text', name: 'report', nullable: true })
  report: string | null

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'finished_at', nullable: true })
  finishedAt: Date | null

  static fromModel(machineOperation: MachineOperationType): MachineOperationOrmEntity {
    const machineOperationOrmEntity = new MachineOperationOrmEntity()
    machineOperationOrmEntity.id = machineOperation.id
    machineOperationOrmEntity.dedupeKey = machineOperation.dedupeKey
    machineOperationOrmEntity.requesterId = machineOperation.requesterId ?? null
    machineOperationOrmEntity.projectTaskId = machineOperation.projectTaskId ?? null
    machineOperationOrmEntity.executionTaskId = machineOperation.executionTaskId ?? null
    machineOperationOrmEntity.requestedBy = machineOperation.requestedBy
    machineOperationOrmEntity.reason = machineOperation.reason
    machineOperationOrmEntity.commands = machineOperation.commands
    machineOperationOrmEntity.commandsHash = machineOperation.commandsHash ?? null
    machineOperationOrmEntity.status = machineOperation.status
    machineOperationOrmEntity.report = machineOperation.report ?? null
    machineOperationOrmEntity.createdAt = machineOperation.createdAt
    machineOperationOrmEntity.finishedAt = machineOperation.finishedAt ?? null
    return machineOperationOrmEntity
  }

  toModel(): MachineOperationType {
    return {
      id: this.id,
      dedupeKey: this.dedupeKey,
      requesterId: this.requesterId ?? undefined,
      projectTaskId: this.projectTaskId ?? undefined,
      executionTaskId: this.executionTaskId ?? undefined,
      requestedBy: this.requestedBy,
      reason: this.reason,
      commands: this.commands,
      commandsHash: this.commandsHash ?? undefined,
      status: this.status,
      report: this.report ?? undefined,
      createdAt: this.createdAt,
      finishedAt: this.finishedAt ?? undefined,
    }
  }
}

import { randomUUID } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { Repository } from 'typeorm'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { MachineOperationStatusEnum as Status } from '../../domain/enums/machine-operation-status.enum.js'
import { MachineOperationRepositoryPort } from '../../domain/ports/machine-operation.repository.port.js'
import type { CreateMachineOperationType, MachineOperationType } from '../../domain/types/machine-operation.type.js'
import { MachineOperationOrmEntity } from './machine-operation.orm-entity.js'

const FINAL_STATUSES: readonly Status[] = [Status.COMPLETED, Status.FAILED, Status.DECLINED]

@Injectable()
export class MachineOperationTypeormRepository extends MachineOperationRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<MachineOperationOrmEntity> {
    return this.transactionalManager.manager.getRepository(MachineOperationOrmEntity)
  }

  async claim(createMachineOperation: CreateMachineOperationType): Promise<MachineOperationType | undefined> {
    const machineOperation: MachineOperationType = { ...createMachineOperation, id: randomUUID(), createdAt: new Date() }
    const result = await this.repository
      .createQueryBuilder()
      .insert()
      .values(MachineOperationOrmEntity.fromModel(machineOperation))
      .orIgnore()
      .returning('id')
      .execute()
    return (result.raw as unknown[]).length ? machineOperation : undefined
  }

  async findByDedupeKey(dedupeKey: string): Promise<MachineOperationType | undefined> {
    return (await this.repository.findOneBy({ dedupeKey }))?.toModel()
  }

  async transition(id: string, from: Status, to: Status, report?: string): Promise<boolean> {
    const result = await this.repository.update(
      { id, status: from },
      { status: to, ...(report === undefined ? {} : { report }), ...(FINAL_STATUSES.includes(to) ? { finishedAt: new Date() } : {}) },
    )
    return result.affected === 1
  }

  async findLatestByCommands(projectTaskId: string, commandsHash: string): Promise<MachineOperationType | undefined> {
    return (await this.repository.findOne({ where: { projectTaskId, commandsHash }, order: { createdAt: 'DESC' } }))?.toModel()
  }

  async findAwaitingByExecution(executionTaskId: string): Promise<MachineOperationType | undefined> {
    return (await this.repository.findOne({ where: { executionTaskId, status: Status.AWAITING_OWNER }, order: { createdAt: 'DESC' } }))?.toModel()
  }

  async findLatestByRequester(requesterId: string): Promise<MachineOperationType | undefined> {
    return (await this.repository.findOne({ where: { requesterId }, order: { createdAt: 'DESC' } }))?.toModel()
  }
}

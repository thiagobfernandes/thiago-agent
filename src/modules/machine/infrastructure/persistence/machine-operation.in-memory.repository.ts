import { randomUUID } from 'node:crypto'
import type { MachineOperationStatusEnum } from '../../domain/enums/machine-operation-status.enum.js'
import { MachineOperationStatusEnum as Status } from '../../domain/enums/machine-operation-status.enum.js'
import { MachineOperationRepositoryPort } from '../../domain/ports/machine-operation.repository.port.js'
import type { CreateMachineOperationType, MachineOperationType } from '../../domain/types/machine-operation.type.js'

export class MachineOperationInMemoryRepository extends MachineOperationRepositoryPort {
  readonly rows: MachineOperationType[] = []

  async claim(createMachineOperation: CreateMachineOperationType): Promise<MachineOperationType | undefined> {
    if (await this.findByDedupeKey(createMachineOperation.dedupeKey)) return undefined
    const machineOperation = { ...createMachineOperation, id: randomUUID(), createdAt: new Date() }
    this.rows.push(machineOperation)
    return { ...machineOperation }
  }

  async findByDedupeKey(dedupeKey: string): Promise<MachineOperationType | undefined> {
    return this.rows.find((row) => row.dedupeKey === dedupeKey)
  }

  async transition(id: string, from: MachineOperationStatusEnum, to: MachineOperationStatusEnum, report?: string): Promise<boolean> {
    const row = this.rows.find((candidate) => candidate.id === id && candidate.status === from)
    if (!row) return false
    Object.assign(row, { status: to, report: report ?? row.report })
    return true
  }

  async findLatestByCommands(projectTaskId: string, commandsHash: string): Promise<MachineOperationType | undefined> {
    return this.rows.findLast((row) => row.projectTaskId === projectTaskId && row.commandsHash === commandsHash)
  }

  async findAwaitingByExecution(executionTaskId: string): Promise<MachineOperationType | undefined> {
    return this.rows.findLast((row) => row.executionTaskId === executionTaskId && row.status === Status.AWAITING_OWNER)
  }

  async findLatestByRequester(requesterId: string): Promise<MachineOperationType | undefined> {
    return this.rows.findLast((row) => row.requesterId === requesterId)
  }
}

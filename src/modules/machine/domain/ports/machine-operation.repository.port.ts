import type { MachineOperationStatusEnum } from '../enums/machine-operation-status.enum.js'
import type { CreateMachineOperationType, MachineOperationType } from '../types/machine-operation.type.js'

export abstract class MachineOperationRepositoryPort {
  // undefined quando a chave já existe: outra entrega do mesmo pedido chegou antes.
  abstract claim(createMachineOperation: CreateMachineOperationType): Promise<MachineOperationType | undefined>
  abstract findByDedupeKey(dedupeKey: string): Promise<MachineOperationType | undefined>
  // Muda só se ainda estiver no estado esperado: a mesma autorização não dispara duas execuções.
  abstract transition(id: string, from: MachineOperationStatusEnum, to: MachineOperationStatusEnum, report?: string): Promise<boolean>
  abstract findLatestByCommands(projectTaskId: string, commandsHash: string): Promise<MachineOperationType | undefined>
  abstract findAwaitingByExecution(executionTaskId: string): Promise<MachineOperationType | undefined>
  abstract findLatestByRequester(requesterId: string): Promise<MachineOperationType | undefined>
}

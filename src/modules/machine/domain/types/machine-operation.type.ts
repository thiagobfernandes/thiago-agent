import type { MachineOperationStatusEnum } from '../enums/machine-operation-status.enum.js'

// Diário do Hermes. A linha nasce antes do primeiro comando: é o que impede uma reentrega de executar tudo de novo.
export type MachineOperationType = {
  id: string
  dedupeKey: string
  requesterId?: string
  projectTaskId?: string
  executionTaskId?: string
  requestedBy: string
  reason: string
  commands: string[]
  // Resumo dos comandos exatos: a autorização do dono vale só para eles.
  commandsHash?: string
  status: MachineOperationStatusEnum
  report?: string
  createdAt: Date
  finishedAt?: Date
}

export type CreateMachineOperationType = Omit<MachineOperationType, 'id' | 'createdAt' | 'finishedAt' | 'report'>

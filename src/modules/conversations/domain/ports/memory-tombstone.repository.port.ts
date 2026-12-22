import type { MemoryTombstoneKindEnum } from '../enums/memory-tombstone-kind.enum.js'
import type { MemoryTombstoneType } from '../types/memory-tombstone.type.js'

export abstract class MemoryTombstoneRepositoryPort {
  // Idempotente: a mesma lápide gravada duas vezes fica uma só.
  abstract save(memoryTombstones: MemoryTombstoneType[]): Promise<void>
  // Quais das impressões digitais pedidas já foram esquecidas.
  abstract findFingerprints(ownerId: string, kind: MemoryTombstoneKindEnum, fingerprints: string[]): Promise<string[]>
}

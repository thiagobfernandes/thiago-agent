import type { MemoryTombstoneKindEnum } from '../../domain/enums/memory-tombstone-kind.enum.js'
import { MemoryTombstoneRepositoryPort } from '../../domain/ports/memory-tombstone.repository.port.js'
import type { MemoryTombstoneType } from '../../domain/types/memory-tombstone.type.js'

export class MemoryTombstoneInMemoryRepository extends MemoryTombstoneRepositoryPort {
  readonly tombstones: MemoryTombstoneType[] = []
  unavailable = false

  async save(memoryTombstones: MemoryTombstoneType[]): Promise<void> {
    this.validateAvailable()
    for (const memoryTombstone of memoryTombstones)
      if (!this.has(memoryTombstone.ownerId, memoryTombstone.kind, memoryTombstone.fingerprint)) this.tombstones.push({ ...memoryTombstone })
  }

  async findFingerprints(ownerId: string, kind: MemoryTombstoneKindEnum, fingerprints: string[]): Promise<string[]> {
    this.validateAvailable()
    return fingerprints.filter((fingerprint) => this.has(ownerId, kind, fingerprint))
  }

  private has(ownerId: string, kind: MemoryTombstoneKindEnum, fingerprint: string): boolean {
    return this.tombstones.some((stored) => stored.ownerId === ownerId && stored.kind === kind && stored.fingerprint === fingerprint)
  }

  private validateAvailable(): void {
    if (this.unavailable) throw new Error('memória indisponível')
  }
}

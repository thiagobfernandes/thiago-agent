import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { MemoryTombstoneKindEnum } from '../../domain/enums/memory-tombstone-kind.enum.js'
import type { MemoryTombstoneType } from '../../domain/types/memory-tombstone.type.js'

@Entity('memory_tombstones')
@Index('idx_memory_tombstones_owner_id_kind_fingerprint', ['ownerId', 'kind', 'fingerprint'], { unique: true })
export class MemoryTombstoneOrmEntity {
  @PrimaryColumn('uuid', { name: 'id' })
  id: string

  @Column({ type: 'text', name: 'owner_id' })
  ownerId: string

  @Column({ type: 'enum', enum: MemoryTombstoneKindEnum, enumName: 'memory_tombstone_kind_enum', name: 'kind' })
  kind: MemoryTombstoneKindEnum

  @Column({ type: 'text', name: 'fingerprint' })
  fingerprint: string

  @Column({ type: 'timestamptz', name: 'forgotten_at' })
  forgottenAt: Date

  static fromModel(memoryTombstone: MemoryTombstoneType): MemoryTombstoneOrmEntity {
    return Object.assign(new MemoryTombstoneOrmEntity(), { id: crypto.randomUUID(), ...memoryTombstone })
  }
}

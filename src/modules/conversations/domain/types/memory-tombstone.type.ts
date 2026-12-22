import type { MemoryTombstoneKindEnum } from '../enums/memory-tombstone-kind.enum.js'

export type MemoryTombstoneType = { ownerId: string; kind: MemoryTombstoneKindEnum; fingerprint: string; forgottenAt: Date }

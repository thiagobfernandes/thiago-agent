import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { MemoryFactKindEnum } from '../../domain/enums/memory-fact-kind.enum.js'
import type { MemoryFactType } from '../../domain/types/memory-fact.type.js'

@Entity('memory_facts')
// Um vigente por assunto no escopo: o anterior recebe superseded_at antes do novo entrar.
@Index('idx_memory_facts_owner_id_account_scope_subject', ['ownerId', 'account', 'scope', 'subject'], { unique: true, where: 'superseded_at IS NULL' })
@Index('idx_memory_facts_owner_id_account_scope_recorded_at', ['ownerId', 'account', 'scope', 'recordedAt'])
export class MemoryFactOrmEntity {
  @PrimaryColumn('uuid', { name: 'id' })
  id: string

  @Column({ type: 'text', name: 'owner_id' })
  ownerId: string

  @Column({ type: 'enum', enum: MemoryAccountEnum, enumName: 'memory_account_enum', name: 'account' })
  account: MemoryAccountEnum

  @Column({ type: 'text', name: 'scope' })
  scope: string

  @Column({ type: 'text', name: 'subject' })
  subject: string

  @Column({ type: 'text', name: 'statement' })
  statement: string

  @Column({ type: 'enum', enum: MemoryFactKindEnum, enumName: 'memory_fact_kind_enum', name: 'kind' })
  kind: MemoryFactKindEnum

  @Column({ type: 'text', name: 'source' })
  source: string

  @Column({ type: 'timestamptz', name: 'recorded_at' })
  recordedAt: Date

  @Column({ type: 'timestamptz', name: 'valid_until', nullable: true })
  validUntil: Date | null

  @Column({ type: 'timestamptz', name: 'superseded_at', nullable: true })
  supersededAt: Date | null

  @Column({ type: 'uuid', name: 'superseded_by_id', nullable: true })
  supersededById: string | null

  static fromModel(memoryFact: MemoryFactType): MemoryFactOrmEntity {
    const memoryFactOrmEntity = new MemoryFactOrmEntity()
    memoryFactOrmEntity.id = memoryFact.id
    memoryFactOrmEntity.ownerId = memoryFact.ownerId
    memoryFactOrmEntity.account = memoryFact.account
    memoryFactOrmEntity.scope = memoryFact.scope
    memoryFactOrmEntity.subject = memoryFact.subject
    memoryFactOrmEntity.statement = memoryFact.statement
    memoryFactOrmEntity.kind = memoryFact.kind
    memoryFactOrmEntity.source = memoryFact.source
    memoryFactOrmEntity.recordedAt = memoryFact.recordedAt
    memoryFactOrmEntity.validUntil = memoryFact.validUntil ?? null
    memoryFactOrmEntity.supersededAt = memoryFact.supersededAt ?? null
    memoryFactOrmEntity.supersededById = memoryFact.supersededById ?? null
    return memoryFactOrmEntity
  }

  toModel(): MemoryFactType {
    return {
      id: this.id,
      ownerId: this.ownerId,
      account: this.account,
      scope: this.scope,
      subject: this.subject,
      statement: this.statement,
      kind: this.kind,
      source: this.source,
      recordedAt: this.recordedAt,
      validUntil: this.validUntil ?? undefined,
      supersededAt: this.supersededAt ?? undefined,
      supersededById: this.supersededById ?? undefined,
    }
  }
}

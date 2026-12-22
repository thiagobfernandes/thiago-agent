import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { UserDirectiveAccountEnum } from '../../domain/enums/user-directive-account.enum.js'
import type { UserDirectiveType } from '../../domain/types/user-directive.type.js'

@Entity('user_directives')
// Uma vigente por chave e escopo: a anterior recebe superseded_at antes da nova entrar.
@Index('idx_user_directives_owner_id_account_scope_key', ['ownerId', 'account', 'scope', 'key'], { unique: true, where: 'superseded_at IS NULL' })
export class UserDirectiveOrmEntity {
  @PrimaryColumn('uuid', { name: 'id' })
  id: string

  @Column({ type: 'text', name: 'owner_id' })
  ownerId: string

  @Column({ type: 'enum', enum: UserDirectiveAccountEnum, enumName: 'user_directive_account_enum', name: 'account' })
  account: UserDirectiveAccountEnum

  @Column({ type: 'text', name: 'scope' })
  scope: string

  @Column({ type: 'text', name: 'key' })
  key: string

  @Column({ type: 'text', name: 'value' })
  value: string

  @Column({ type: 'text', name: 'source' })
  source: string

  @Column({ type: 'timestamptz', name: 'valid_from' })
  validFrom: Date

  @Column({ type: 'timestamptz', name: 'superseded_at', nullable: true })
  supersededAt: Date | null

  @Column({ type: 'uuid', name: 'superseded_by_id', nullable: true })
  supersededById: string | null

  static fromModel(userDirective: UserDirectiveType): UserDirectiveOrmEntity {
    const userDirectiveOrmEntity = new UserDirectiveOrmEntity()
    userDirectiveOrmEntity.id = userDirective.id
    userDirectiveOrmEntity.ownerId = userDirective.ownerId
    userDirectiveOrmEntity.account = userDirective.account
    userDirectiveOrmEntity.scope = userDirective.scope
    userDirectiveOrmEntity.key = userDirective.key
    userDirectiveOrmEntity.value = userDirective.value
    userDirectiveOrmEntity.source = userDirective.source
    userDirectiveOrmEntity.validFrom = userDirective.validFrom
    userDirectiveOrmEntity.supersededAt = userDirective.supersededAt ?? null
    userDirectiveOrmEntity.supersededById = userDirective.supersededById ?? null
    return userDirectiveOrmEntity
  }

  toModel(): UserDirectiveType {
    return {
      id: this.id,
      ownerId: this.ownerId,
      account: this.account,
      scope: this.scope,
      key: this.key,
      value: this.value,
      source: this.source,
      validFrom: this.validFrom,
      supersededAt: this.supersededAt ?? undefined,
      supersededById: this.supersededById ?? undefined,
    }
  }
}

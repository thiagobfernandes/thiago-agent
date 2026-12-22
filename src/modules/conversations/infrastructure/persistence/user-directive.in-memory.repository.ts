import { randomUUID } from 'node:crypto'
import type { UserDirectiveAccountEnum } from '../../domain/enums/user-directive-account.enum.js'
import { UserDirectiveRepositoryPort } from '../../domain/ports/user-directive.repository.port.js'
import type { CreateUserDirectiveType, UserDirectiveType } from '../../domain/types/user-directive.type.js'

// Mesma semântica do adapter TypeORM, para testes sem banco: histórico preservado e uma vigente por chave e escopo.
export class UserDirectiveInMemoryRepository extends UserDirectiveRepositoryPort {
  readonly directives: UserDirectiveType[] = []
  unavailable = false

  async findActive(ownerId: string, accounts: UserDirectiveAccountEnum[], scopes: string[]): Promise<UserDirectiveType[]> {
    if (this.unavailable) throw new Error('memória indisponível')
    return this.directives
      .filter((userDirective) => userDirective.ownerId === ownerId && accounts.includes(userDirective.account) && scopes.includes(userDirective.scope))
      .filter((userDirective) => !userDirective.supersededAt)
      .toSorted((first, second) => second.validFrom.getTime() - first.validFrom.getTime())
      .map((userDirective) => ({ ...userDirective }))
  }

  async replace(createUserDirective: CreateUserDirectiveType): Promise<UserDirectiveType> {
    if (this.unavailable) throw new Error('memória indisponível')
    const userDirective: UserDirectiveType = { ...createUserDirective, id: randomUUID() }
    for (const current of this.directives.filter((candidate) => isSameSlot(candidate, createUserDirective) && !candidate.supersededAt))
      Object.assign(current, { supersededAt: userDirective.validFrom, supersededById: userDirective.id })
    this.directives.push(userDirective)
    return { ...userDirective }
  }
}

function isSameSlot(userDirective: UserDirectiveType, createUserDirective: CreateUserDirectiveType): boolean {
  return (
    userDirective.ownerId === createUserDirective.ownerId &&
    userDirective.account === createUserDirective.account &&
    userDirective.scope === createUserDirective.scope &&
    userDirective.key === createUserDirective.key
  )
}

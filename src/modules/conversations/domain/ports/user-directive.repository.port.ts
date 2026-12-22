import type { MemoryAccountEnum } from '../enums/memory-account.enum.js'
import type { CreateUserDirectiveType, UserDirectiveType } from '../types/user-directive.type.js'

export abstract class UserDirectiveRepositoryPort {
  // Só as vigentes (sem substituição) dos escopos pedidos.
  abstract findActive(ownerId: string, accounts: MemoryAccountEnum[], scopes: string[]): Promise<UserDirectiveType[]>
  // Fecha a vigente da mesma chave no mesmo escopo e grava a nova. Chamado dentro de transação; o índice único parcial é a última defesa.
  abstract replace(createUserDirective: CreateUserDirectiveType): Promise<UserDirectiveType>
  // Esquecer apaga todas as versões da chave no escopo (a vigente e as substituídas) e devolve o que apagou.
  abstract deleteSlot(ownerId: string, account: MemoryAccountEnum, scope: string, key: string): Promise<UserDirectiveType[]>
}

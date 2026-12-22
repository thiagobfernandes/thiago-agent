import type { UserDirectiveAccountEnum } from '../enums/user-directive-account.enum.js'

// Escopo: 'global' ou 'project:<slug>'. Texto não nulo para o índice único parcial valer também no global.
export type UserDirectiveType = {
  id: string
  ownerId: string
  account: UserDirectiveAccountEnum
  scope: string
  key: string
  value: string
  // De onde veio: 'whatsapp:<id da mensagem do dono>'. Só mensagem do próprio dono cria preferência.
  source: string
  validFrom: Date
  supersededAt?: Date
  supersededById?: string
}

export type CreateUserDirectiveType = Omit<UserDirectiveType, 'id' | 'supersededAt' | 'supersededById'>

export const GLOBAL_DIRECTIVE_SCOPE = 'global'

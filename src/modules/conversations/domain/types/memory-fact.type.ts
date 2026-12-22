import type { MemoryAccountEnum } from '../enums/memory-account.enum.js'
import type { MemoryFactKindEnum } from '../enums/memory-fact-kind.enum.js'

export type MemoryFactType = {
  id: string
  ownerId: string
  account: MemoryAccountEnum
  // 'global' ou 'project:<slug>' (só projeto protegido tem escopo próprio).
  scope: string
  // Assunto normalizado: a decisão nova sobre o mesmo assunto substitui a anterior.
  subject: string
  statement: string
  kind: MemoryFactKindEnum
  // 'whatsapp:<id da mensagem do dono>' ou 'summary:<id do resumo>'.
  source: string
  recordedAt: Date
  validUntil?: Date
  supersededAt?: Date
  supersededById?: string
}

export type CreateMemoryFactType = Omit<MemoryFactType, 'id' | 'supersededAt' | 'supersededById'>

export enum MemoryFactRecordResultEnum {
  RECORDED = 'recorded',
  UNCHANGED = 'unchanged',
  // Hipótese não substitui decisão nem fato vigente do mesmo assunto.
  IGNORED = 'ignored',
}

import type { MemoryAccountEnum } from '../enums/memory-account.enum.js'
import type { CreateMemoryFactType, MemoryFactRecordResultEnum, MemoryFactType } from '../types/memory-fact.type.js'

export abstract class MemoryFactRepositoryPort {
  // Vigentes (sem substituição e dentro da validade), mais novas primeiro, até `limit`.
  abstract findActive(ownerId: string, account: MemoryAccountEnum, scope: string, now: Date, limit: number): Promise<MemoryFactType[]>
  // Decisão e fato substituem o que houver do assunto; hipótese só substitui hipótese. Mesmo enunciado vigente = nada muda.
  abstract record(createMemoryFact: CreateMemoryFactType): Promise<MemoryFactRecordResultEnum>
  // Esquecer apaga todas as versões do assunto no escopo e devolve o que apagou (para propagar aos resumos).
  abstract deleteSubject(ownerId: string, account: MemoryAccountEnum, scope: string, subject: string): Promise<MemoryFactType[]>
}

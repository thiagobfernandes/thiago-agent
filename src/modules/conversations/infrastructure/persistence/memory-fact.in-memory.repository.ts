import { randomUUID } from 'node:crypto'
import type { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { MemoryFactRepositoryPort } from '../../domain/ports/memory-fact.repository.port.js'
import { MemoryFactRecordResultEnum, type CreateMemoryFactType, type MemoryFactType } from '../../domain/types/memory-fact.type.js'
import { decideFactRecord } from './memory-fact.rules.js'

// Mesma semântica do adapter TypeORM, para testes sem banco.
export class MemoryFactInMemoryRepository extends MemoryFactRepositoryPort {
  readonly facts: MemoryFactType[] = []
  unavailable = false

  async findActive(ownerId: string, account: MemoryAccountEnum, scope: string, now: Date, limit: number): Promise<MemoryFactType[]> {
    this.validateAvailable()
    return this.facts
      .filter((memoryFact) => memoryFact.ownerId === ownerId && memoryFact.account === account && memoryFact.scope === scope)
      .filter((memoryFact) => !memoryFact.supersededAt && (!memoryFact.validUntil || memoryFact.validUntil > now))
      .toSorted((first, second) => second.recordedAt.getTime() - first.recordedAt.getTime())
      .slice(0, limit)
      .map((memoryFact) => ({ ...memoryFact }))
  }

  async record(createMemoryFact: CreateMemoryFactType): Promise<MemoryFactRecordResultEnum> {
    this.validateAvailable()
    const current = this.facts.find(
      (memoryFact) =>
        !memoryFact.supersededAt &&
        memoryFact.ownerId === createMemoryFact.ownerId &&
        memoryFact.account === createMemoryFact.account &&
        memoryFact.scope === createMemoryFact.scope &&
        memoryFact.subject === createMemoryFact.subject,
    )
    const memoryFactRecordResult = decideFactRecord(current, createMemoryFact)
    if (memoryFactRecordResult !== MemoryFactRecordResultEnum.RECORDED) return memoryFactRecordResult
    const memoryFact: MemoryFactType = { ...createMemoryFact, id: randomUUID() }
    if (current) Object.assign(current, { supersededAt: memoryFact.recordedAt, supersededById: memoryFact.id })
    this.facts.push(memoryFact)
    return memoryFactRecordResult
  }

  async deleteSubject(ownerId: string, account: MemoryAccountEnum, scope: string, subject: string): Promise<MemoryFactType[]> {
    this.validateAvailable()
    const deleted = this.facts.filter(
      (memoryFact) => memoryFact.ownerId === ownerId && memoryFact.account === account && memoryFact.scope === scope && memoryFact.subject === subject,
    )
    for (const memoryFact of deleted) this.facts.splice(this.facts.indexOf(memoryFact), 1)
    return deleted
  }

  private validateAvailable(): void {
    if (this.unavailable) throw new Error('memória indisponível')
  }
}

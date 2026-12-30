import { ArgosAdviceMemoryRepositoryPort } from '../../domain/ports/argos-advice-memory.repository.port.js'
import type { ArgosAdviceMemoryType } from '../../domain/types/argos-advice-memory.type.js'

export class ArgosAdviceMemoryInMemoryRepository extends ArgosAdviceMemoryRepositoryPort {
  readonly rows: ArgosAdviceMemoryType[] = []

  async findLatest(projectId: string, questionHash: string, since: Date): Promise<ArgosAdviceMemoryType | undefined> {
    return this.rows.findLast((row) => row.projectId === projectId && row.questionHash === questionHash && row.createdAt >= since)
  }

  async append(argosAdviceMemory: ArgosAdviceMemoryType): Promise<void> {
    this.rows.push(argosAdviceMemory)
  }
}

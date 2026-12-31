import { DevSessionStatusEnum } from '../../domain/enums/dev-session-status.enum.js'
import { DevSessionRepositoryPort } from '../../domain/ports/dev-session.repository.port.js'
import type { DevSessionChangesType, DevSessionType } from '../../domain/types/dev-session.type.js'

export class DevSessionInMemoryRepository extends DevSessionRepositoryPort {
  // A última gravada fica no fim, no lugar de ordenar por updatedAt.
  rows: DevSessionType[] = []

  async create(devSession: DevSessionType): Promise<void> {
    this.rows.push({ ...devSession })
  }

  async update(id: string, devSessionChanges: DevSessionChangesType): Promise<void> {
    const row = this.rows.find((candidate) => candidate.id === id)
    if (row) this.rows = [...this.rows.filter((candidate) => candidate !== row), { ...row, ...devSessionChanges, updatedAt: new Date() }]
  }

  async findLatest(ownerId: string, projectSlug?: string): Promise<DevSessionType | undefined> {
    const rows = this.rows.filter((row) => row.ownerId === ownerId && (!projectSlug || row.projectSlug === projectSlug))
    const latest = rows.findLast((row) => row.status === DevSessionStatusEnum.OPEN) ?? rows.at(-1)
    return latest && { ...latest }
  }
}

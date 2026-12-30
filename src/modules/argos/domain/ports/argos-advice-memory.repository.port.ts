import type { ArgosAdviceMemoryType } from '../types/argos-advice-memory.type.js'

export abstract class ArgosAdviceMemoryRepositoryPort {
  abstract findLatest(projectId: string, questionHash: string, since: Date): Promise<ArgosAdviceMemoryType | undefined>
  abstract append(argosAdviceMemory: ArgosAdviceMemoryType): Promise<void>
}

import { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { GLOBAL_DIRECTIVE_SCOPE } from '../../domain/types/user-directive.type.js'

export type MemoryProjectType = { slug: string; name?: string; professional: boolean }

// Onde uma memória mora e quem pode lê-la: só projeto protegido tem escopo próprio; o resto é o global da conta pessoal.
export type MemoryScopeType = { ownerId: string; account: MemoryAccountEnum; scope: string; project?: MemoryProjectType }

export function buildMemoryScope(ownerId: string, project?: MemoryProjectType): MemoryScopeType {
  if (!project) return { ownerId, account: MemoryAccountEnum.PERSONAL, scope: GLOBAL_DIRECTIVE_SCOPE }
  return { ownerId, account: project.professional ? MemoryAccountEnum.WORK : MemoryAccountEnum.PERSONAL, scope: 'project:' + project.slug, project }
}

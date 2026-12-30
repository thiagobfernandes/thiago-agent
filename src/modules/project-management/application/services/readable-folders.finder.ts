import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import type { ProjectEntity } from '../../domain/entities/project.entity.js'
import { TaskManager } from './task-manager.service.js'

// Caracteres que mudariam o sentido da regra de permissão do SDK (glob ou parênteses).
const UNSAFE_RULE_CHARACTERS = /[*?[\]{}()!,\\]/

// Pastas que o Atlas lê ao planejar, além da do projeto (decisão do dono, 28/12/2026): as pastas normais da home. Ficam de fora
// as ocultas (.ssh, .config, .claude...), arquivos soltos, atalhos e tudo que tenha nome ou caminho de projeto profissional ou
// confidencial. Planejando um projeto desses, nada além da pasta dele.
export async function findReadableFolders(project: ProjectEntity, projects: ProjectEntity[], home = homedir()): Promise<string[]> {
  if (TaskManager.sensitive(project)) return []
  const restricted = projects.filter((candidate) => TaskManager.sensitive(candidate))
  const restrictedPaths = restricted.flatMap(({ workspacePath }) => (workspacePath ? [path.resolve(workspacePath)] : []))
  const restrictedNames = [...new Set([...restricted.map(({ slug }) => slug), ...restrictedPaths.map((folder) => path.basename(folder))])].map((name) =>
    name.toLowerCase(),
  )
  return listFolders(home, restrictedPaths, restrictedNames)
}

async function listFolders(parent: string, restrictedPaths: string[], restrictedNames: string[]): Promise<string[]> {
  const entries = await readdir(parent, { withFileTypes: true }).catch(() => [])
  const folders = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && !UNSAFE_RULE_CHARACTERS.test(entry.name))
      .filter((entry) => !restrictedNames.some((name) => entry.name.toLowerCase().includes(name)))
      .map(async (entry) => {
        const folder = path.join(parent, entry.name)
        if (restrictedPaths.includes(folder)) return []
        // Pasta que guarda um projeto restrito é aberta filha por filha, para liberar só as outras.
        return restrictedPaths.some((restrictedPath) => restrictedPath.startsWith(folder + path.sep))
          ? listFolders(folder, restrictedPaths, restrictedNames)
          : [folder]
      }),
  )
  return folders.flat()
}

import { createHash } from 'node:crypto'
import { copyFile, lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { isSecretPath } from '../../../../shared/agent-kit/infrastructure/secret-file.hook.js'

// Contexto copiado para o worktree (arquivos fora do git do repositório principal ou pedidos pelos agentes). O manifesto, na pasta
// git própria do worktree, guarda o hash de cada cópia: na entrega, o que continua igual sai do commit; o que a tarefa mudou entra.
export const CONTEXT_MANIFEST_FILE = 'nous-context.json'
export const EXTERNAL_CONTEXT_DIRECTORY = '.nous-contexto'
const SKIPPED_DIRECTORIES = new Set(['.git', 'node_modules'])

export type ContextLimitsType = { maxFileBytes: number; maxTotalBytes: number; maxFiles: number }

export type ContextBudgetType = { files: number; bytes: number }

export type ContextManifestType = Record<string, string>

export type CopiedContextFileType = { source: string; target: string; relativeTarget: string; hash: string }

export function isContextPathAllowed(absolutePath: string): boolean {
  return !isSecretPath(absolutePath) && !absolutePath.split(path.sep).some((segment) => SKIPPED_DIRECTORIES.has(segment))
}

// Não sobrescreve: arquivo que já existe no worktree é da tarefa (ou já foi copiado antes, na retomada).
export async function copyContextFile(
  source: string,
  workspacePath: string,
  relativeTarget: string,
  limits: ContextLimitsType,
  budget: ContextBudgetType,
): Promise<CopiedContextFileType | undefined> {
  const target = path.join(workspacePath, relativeTarget)
  if (!isContextPathAllowed(source) || !isInside(workspacePath, target)) return undefined
  const sourceInfo = await lstat(source).catch(() => undefined)
  if (!sourceInfo?.isFile() || sourceInfo.size > limits.maxFileBytes) return undefined
  if (budget.files >= limits.maxFiles || budget.bytes + sourceInfo.size > limits.maxTotalBytes) return undefined
  if (await lstat(target).catch(() => undefined)) return undefined
  await mkdir(path.dirname(target), { recursive: true })
  await copyFile(source, target)
  budget.files += 1
  budget.bytes += sourceInfo.size
  return { source, target, relativeTarget, hash: await hashFile(target) }
}

export async function listContextFiles(directory: string, limits: ContextLimitsType): Promise<string[]> {
  const files: string[] = []
  const pending = [directory]
  while (pending.length && files.length < limits.maxFiles) {
    const current = pending.shift() as string
    for (const entry of await readdir(current, { withFileTypes: true }).catch(() => [])) {
      const entryPath = path.join(current, entry.name)
      if (!isContextPathAllowed(entryPath)) continue
      if (entry.isDirectory()) pending.push(entryPath)
      else if (entry.isFile()) files.push(entryPath)
    }
  }
  return files.slice(0, limits.maxFiles)
}

export async function readContextManifest(gitDirectory: string): Promise<ContextManifestType> {
  try {
    return JSON.parse(await readFile(path.join(gitDirectory, CONTEXT_MANIFEST_FILE), 'utf8')) as ContextManifestType
  } catch {
    return {}
  }
}

export async function recordContextFiles(gitDirectory: string, copiedFiles: CopiedContextFileType[]): Promise<void> {
  if (!copiedFiles.length) return
  const contextManifest = await readContextManifest(gitDirectory)
  for (const copiedFile of copiedFiles) contextManifest[copiedFile.relativeTarget] = copiedFile.hash
  await writeFile(path.join(gitDirectory, CONTEXT_MANIFEST_FILE), JSON.stringify(contextManifest, null, 2))
}

// Cópias que a tarefa não alterou: saem do commit da entrega.
export async function findUntouchedContextFiles(workspacePath: string, contextManifest: ContextManifestType): Promise<string[]> {
  const untouched: string[] = []
  for (const [relativeTarget, hash] of Object.entries(contextManifest)) {
    const current = await hashFile(path.join(workspacePath, relativeTarget)).catch(() => undefined)
    if (current === hash) untouched.push(relativeTarget)
  }
  return untouched
}

export async function hashFile(filePath: string): Promise<string> {
  return createHash('sha256')
    .update(await readFile(filePath))
    .digest('hex')
}

export function isInside(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate)
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))
}

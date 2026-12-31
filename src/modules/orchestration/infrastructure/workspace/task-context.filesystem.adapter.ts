import { execFile } from 'node:child_process'
import { copyFile, mkdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { Injectable } from '@nestjs/common'
import { TaskContextPort } from '../../domain/ports/task-context.port.js'
import type { ExportTaskDeliverablesPropsType, ImportTaskContextPropsType, ImportedTaskContextType } from '../../domain/types/task-context.type.js'
import {
  copyContextFile,
  EXTERNAL_CONTEXT_DIRECTORY,
  isContextPathAllowed,
  isInside,
  listContextFiles,
  recordContextFiles,
  type ContextBudgetType,
  type ContextLimitsType,
  type CopiedContextFileType,
} from './task-context.files.js'

const runFile = promisify(execFile)
const IMPORT_LIMITS: ContextLimitsType = { maxFileBytes: 10 * 1024 * 1024, maxTotalBytes: 50 * 1024 * 1024, maxFiles: 500 }
// Mesma pasta das imagens geradas pelo runtime: está entre as pastas que o WhatsApp aceita enviar.
const DELIVERABLES_PATH = 'storage/documents/generated'
const DELIVERABLE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp'])
const MAX_DELIVERABLE_BYTES = 16 * 1024 * 1024

type ImportTargetType = { source: string; workspacePath: string; relativeTarget: string }

// Só em worktree de tarefa: copiar para a pasta real do projeto mexeria no que o dono usa. Do próprio repositório vai para o mesmo
// caminho relativo; de outra pasta liberada, para .nous-contexto/<pasta>/. O manifesto tira do commit o que a tarefa não mudou.
@Injectable()
export class TaskContextFilesystemAdapter extends TaskContextPort {
  async importPaths({ workspacePath: requestedWorkspace, paths, allowedRoots }: ImportTaskContextPropsType): Promise<ImportedTaskContextType> {
    const workspacePath = await realpath(requestedWorkspace).catch(() => requestedWorkspace)
    const importedTaskContext: ImportedTaskContextType = { imported: [], refused: [] }
    const worktree = await findWorktree(workspacePath)
    if (!worktree) return { imported: [], refused: paths.map((requestedPath) => ({ path: requestedPath, reason: 'a pasta da tarefa não é um worktree' })) }
    const roots = await resolveRoots([worktree.repositoryRoot, ...allowedRoots])
    const budget: ContextBudgetType = { files: 0, bytes: 0 }
    const copiedFiles: CopiedContextFileType[] = []
    for (const requestedPath of new Set(paths)) {
      const refusal = await this.importPath(requestedPath, { workspacePath, repositoryRoot: roots[0], roots, budget, copiedFiles, importedTaskContext })
      if (refusal) importedTaskContext.refused.push({ path: requestedPath, reason: refusal })
    }
    await recordContextFiles(worktree.gitDirectory, copiedFiles)
    return importedTaskContext
  }

  async exportDeliverables({ workspacePath, paths, executionTaskId }: ExportTaskDeliverablesPropsType): Promise<string[]> {
    const workspaceRoot = await realpath(workspacePath)
    const destination = path.resolve(process.cwd(), DELIVERABLES_PATH, executionTaskId, 'final')
    const exported: string[] = []
    for (const deliverable of paths) {
      const source = await realpath(path.resolve(workspaceRoot, deliverable)).catch(() => undefined)
      if (!source || !(await isDeliverable(workspaceRoot, source))) continue
      await mkdir(destination, { recursive: true })
      const target = path.join(destination, path.basename(source))
      await copyFile(source, target)
      exported.push(target)
    }
    return exported
  }

  private async importPath(
    requestedPath: string,
    context: {
      workspacePath: string
      repositoryRoot: string
      roots: string[]
      budget: ContextBudgetType
      copiedFiles: CopiedContextFileType[]
      importedTaskContext: ImportedTaskContextType
    },
  ): Promise<string | undefined> {
    if (!path.isAbsolute(requestedPath)) return 'caminho relativo: informe o caminho absoluto'
    const source = await realpath(requestedPath).catch(() => undefined)
    if (!source) return 'não existe'
    if (!isContextPathAllowed(source)) return 'arquivo protegido'
    if (isInside(context.workspacePath, source)) {
      context.importedTaskContext.imported.push({ source, target: source })
      return undefined
    }
    const root = context.roots.find((candidateRoot) => isInside(candidateRoot, source))
    if (!root) return 'fora das pastas liberadas para esta tarefa'
    const targets = await buildTargets(source, root, context.repositoryRoot, context.workspacePath)
    const copied = await copyTargets(targets, context.budget)
    context.copiedFiles.push(...copied)
    const target = path.join(context.workspacePath, buildRelativeTarget(source, root, context.repositoryRoot))
    // Já existia no worktree (cópia anterior ou arquivo da tarefa): o agente lê o que está lá.
    if (!copied.length && !(await stat(target).catch(() => undefined))) return 'grande demais ou acima do limite de cópia'
    context.importedTaskContext.imported.push({ source, target })
    return undefined
  }
}

async function findWorktree(workspacePath: string): Promise<{ repositoryRoot: string; gitDirectory: string } | undefined> {
  try {
    const [gitDirectory, commonDirectory] = (
      await runFile('git', ['rev-parse', '--absolute-git-dir', '--path-format=absolute', '--git-common-dir'], { cwd: workspacePath, timeout: 10_000 })
    ).stdout
      .trim()
      .split('\n')
    if (gitDirectory === commonDirectory) return undefined
    return { repositoryRoot: path.dirname(commonDirectory), gitDirectory }
  } catch {
    return undefined
  }
}

async function resolveRoots(roots: string[]): Promise<string[]> {
  const resolved = await Promise.all(roots.map((root) => realpath(root).catch(() => undefined)))
  return resolved.filter((root): root is string => Boolean(root))
}

export function buildRelativeTarget(source: string, root: string, repositoryRoot: string): string {
  const relative = path.relative(root, source)
  return root === repositoryRoot ? relative : path.join(EXTERNAL_CONTEXT_DIRECTORY, path.basename(root), relative)
}

async function buildTargets(source: string, root: string, repositoryRoot: string, workspacePath: string): Promise<ImportTargetType[]> {
  const sourceInfo = await stat(source)
  const files = sourceInfo.isDirectory() ? await listContextFiles(source, IMPORT_LIMITS) : [source]
  return files.map((file) => ({ source: file, workspacePath, relativeTarget: buildRelativeTarget(file, root, repositoryRoot) }))
}

async function copyTargets(targets: ImportTargetType[], budget: ContextBudgetType): Promise<CopiedContextFileType[]> {
  const copied: CopiedContextFileType[] = []
  for (const { source, workspacePath, relativeTarget } of targets) {
    const copiedFile = await copyContextFile(source, workspacePath, relativeTarget, IMPORT_LIMITS, budget)
    if (copiedFile) copied.push(copiedFile)
  }
  return copied
}

async function isDeliverable(workspaceRoot: string, source: string): Promise<boolean> {
  if (!isInside(workspaceRoot, source) || !isContextPathAllowed(source) || !DELIVERABLE_EXTENSIONS.has(path.extname(source).toLowerCase())) return false
  const sourceInfo = await stat(source)
  return sourceInfo.isFile() && sourceInfo.size <= MAX_DELIVERABLE_BYTES
}

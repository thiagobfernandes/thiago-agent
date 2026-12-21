import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'

export enum WhatsAppDocumentRejectionEnum {
  NOT_FOUND = 'not_found',
  OUTSIDE_ALLOWED_DIRS = 'outside_allowed_dirs',
}

export const WHATSAPP_DOCUMENT_REJECTION_TEXTS: Record<WhatsAppDocumentRejectionEnum, string> = {
  [WhatsAppDocumentRejectionEnum.NOT_FOUND]: 'não achei o arquivo',
  [WhatsAppDocumentRejectionEnum.OUTSIDE_ALLOWED_DIRS]: 'o arquivo está fora das pastas liberadas para envio',
}

export type WhatsAppDocumentCheckType = { realFilePath: string } | { rejectionReason: WhatsAppDocumentRejectionEnum }

const ALLOWED_DIRS_SEPARATOR = ','
const PARENT_DIRECTORY = '..'

export function extractAllowedDirs(rawValue: string): string[] {
  return rawValue
    .split(ALLOWED_DIRS_SEPARATOR)
    .flatMap((allowedDirsChunk) => allowedDirsChunk.split(path.delimiter))
    .map((allowedDir) => allowedDir.trim())
    .filter((allowedDir) => allowedDir.length > 0)
}

// Pasta permitida que não existe é ignorada: uma entrada errada na env não pode bloquear as demais.
export async function resolveAllowedDirs(allowedDirs: string[]): Promise<string[]> {
  const realAllowedDirs = await Promise.all(allowedDirs.map((allowedDir) => resolveRealPathOrUndefined(allowedDir)))
  return realAllowedDirs.filter((realAllowedDir): realAllowedDir is string => realAllowedDir !== undefined)
}

// Tudo é checado sobre o caminho real (realpath): '../' e symlinks não conseguem escapar das pastas nem disfarçar a extensão.
export async function findDocumentRejection(filePath: string, allowedDirs: string[]): Promise<WhatsAppDocumentCheckType> {
  const realFilePath = await resolveRealFilePathOrUndefined(filePath)
  if (!realFilePath) return { rejectionReason: WhatsAppDocumentRejectionEnum.NOT_FOUND }
  const realAllowedDirs = await resolveAllowedDirs(allowedDirs)
  if (!isInsideAnyDir(realFilePath, realAllowedDirs)) return { rejectionReason: WhatsAppDocumentRejectionEnum.OUTSIDE_ALLOWED_DIRS }
  return { realFilePath }
}

async function resolveRealFilePathOrUndefined(filePath: string): Promise<string | undefined> {
  const realFilePath = await resolveRealPathOrUndefined(filePath)
  if (!realFilePath) return undefined
  const fileStats = await stat(realFilePath)
  return fileStats.isFile() ? realFilePath : undefined
}

async function resolveRealPathOrUndefined(targetPath: string): Promise<string | undefined> {
  try {
    return await realpath(targetPath)
  } catch {
    return undefined
  }
}

function isInsideAnyDir(filePath: string, dirs: string[]): boolean {
  return dirs.some((dir) => isInsideDir(filePath, dir))
}

function isInsideDir(filePath: string, dir: string): boolean {
  const relativePath = path.relative(dir, filePath)
  const leavesDir = relativePath === PARENT_DIRECTORY || relativePath.startsWith(`${PARENT_DIRECTORY}${path.sep}`)
  return relativePath.length > 0 && !leavesDir && !path.isAbsolute(relativePath)
}

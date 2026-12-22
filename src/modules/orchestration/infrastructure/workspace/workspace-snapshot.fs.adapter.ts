import { createHash } from 'node:crypto'
import { readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { Injectable } from '@nestjs/common'
import { isSecretPath } from '../../../../shared/agent-kit/infrastructure/secret-file.hook.js'
import { WorkspaceSnapshotPort } from '../../domain/ports/workspace-snapshot.port.js'

const MAX_FINGERPRINT_FILES = 30
const MAX_FINGERPRINT_BYTES = 2 * 1024 * 1024

@Injectable()
export class WorkspaceSnapshotFsAdapter extends WorkspaceSnapshotPort {
  async fingerprint(workspacePath: string, relativePaths: string[]): Promise<Record<string, string>> {
    const root = await realpath(workspacePath)
    const uniquePaths = [...new Set(relativePaths)].slice(0, MAX_FINGERPRINT_FILES)
    const entries = await Promise.all(uniquePaths.map(async (relativePath) => [relativePath, await this.hashInside(root, relativePath)] as const))
    return Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry[1] !== undefined))
  }

  // realpath barra ../ e symlink para fora do workspace; arquivo protegido nunca é lido, nem para hash.
  private async hashInside(root: string, relativePath: string): Promise<string | undefined> {
    if (path.isAbsolute(relativePath) || isSecretPath(relativePath)) return undefined
    try {
      const filePath = await realpath(path.join(root, relativePath))
      if (!filePath.startsWith(root + path.sep) || isSecretPath(filePath)) return undefined
      const fileStat = await stat(filePath)
      if (!fileStat.isFile() || fileStat.size > MAX_FINGERPRINT_BYTES) return undefined
      return createHash('sha256')
        .update(await readFile(filePath))
        .digest('hex')
    } catch {
      // Arquivo que não existe (ainda) não tem impressão digital: o Developer trata como "não conferido".
      return undefined
    }
  }
}

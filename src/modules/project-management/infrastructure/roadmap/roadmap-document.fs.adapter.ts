import { readFile, realpath, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Injectable } from '@nestjs/common'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { isSecretPath } from '../../../../shared/agent-kit/infrastructure/secret-file.hook.js'
import { RoadmapDocumentPort } from '../../domain/ports/roadmap-document.port.js'

const MAX_ROADMAP_BYTES = 200_000

// O roadmap é um .md dentro da pasta do projeto: realpath impede escapar por ../ ou symlink, e arquivo de segredo é recusado.
@Injectable()
export class RoadmapDocumentFsAdapter extends RoadmapDocumentPort {
  async read(workspacePath: string, documentPath: string): Promise<string> {
    const resolvedPath = await this.resolveOrFail(workspacePath, documentPath)
    if ((await stat(resolvedPath)).size > MAX_ROADMAP_BYTES) throw this.invalid('roadmap larger than 200 KB')
    return readFile(resolvedPath, 'utf8')
  }

  async write(workspacePath: string, documentPath: string, content: string): Promise<void> {
    await writeFile(await this.resolveOrFail(workspacePath, documentPath), content, 'utf8')
  }

  private async resolveOrFail(workspacePath: string, documentPath: string): Promise<string> {
    if (!documentPath.endsWith('.md') || path.isAbsolute(documentPath) || isSecretPath(documentPath))
      throw this.invalid('roadmap must be a .md inside the project')
    const root = await realpath(workspacePath)
    const resolvedPath = await realpath(path.join(root, documentPath)).catch(() => {
      throw this.invalid('roadmap not found: ' + documentPath)
    })
    if (!resolvedPath.startsWith(root + path.sep) || isSecretPath(resolvedPath)) throw this.invalid('roadmap must be a .md inside the project')
    return resolvedPath
  }

  private invalid(detail: string): DomainException {
    return new DomainException('read-roadmap', 'invalid roadmap', detail, ExceptionStatusEnum.BAD_REQUEST)
  }
}

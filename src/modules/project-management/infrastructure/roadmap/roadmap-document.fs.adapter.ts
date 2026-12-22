import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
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

  async create(workspacePath: string, documentPath: string, content: string): Promise<boolean> {
    this.validateDocumentPath(documentPath)
    const root = await realpath(workspacePath)
    const targetPath = path.resolve(root, documentPath)
    if (!this.isInside(root, targetPath)) throw this.outside()
    // A pasta pode ser (ou passar por) um symlink: confere o destino real antes de criar e antes de escrever.
    await this.validateRealParent(root, path.dirname(targetPath))
    await mkdir(path.dirname(targetPath), { recursive: true })
    const realTargetPath = path.join(await realpath(path.dirname(targetPath)), path.basename(targetPath))
    if (!this.isInside(root, realTargetPath)) throw this.outside()
    try {
      await writeFile(realTargetPath, content, { encoding: 'utf8', flag: 'wx' })
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
      throw error
    }
  }

  private async validateRealParent(root: string, parentPath: string): Promise<void> {
    let existingPath = parentPath
    while (existingPath !== root && !(await realpath(existingPath).catch(() => undefined))) existingPath = path.dirname(existingPath)
    const realExistingPath = await realpath(existingPath)
    if (realExistingPath !== root && !realExistingPath.startsWith(root + path.sep)) throw this.outside()
  }

  private async resolveOrFail(workspacePath: string, documentPath: string): Promise<string> {
    this.validateDocumentPath(documentPath)
    const root = await realpath(workspacePath)
    const resolvedPath = await realpath(path.join(root, documentPath)).catch(() => {
      throw this.invalid('roadmap not found: ' + documentPath)
    })
    if (!this.isInside(root, resolvedPath)) throw this.outside()
    return resolvedPath
  }

  private validateDocumentPath(documentPath: string): void {
    if (!documentPath.endsWith('.md') || path.isAbsolute(documentPath) || isSecretPath(documentPath)) throw this.outside()
  }

  private isInside(root: string, candidatePath: string): boolean {
    return candidatePath.startsWith(root + path.sep) && !isSecretPath(candidatePath)
  }

  private outside(): DomainException {
    return this.invalid('roadmap must be a .md inside the project')
  }

  private invalid(detail: string): DomainException {
    return new DomainException('read-roadmap', 'invalid roadmap', detail, ExceptionStatusEnum.BAD_REQUEST)
  }
}

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Injectable } from '@nestjs/common'
import { ExceptionStatusEnum } from '../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../shared/domain/exceptions/domain.exception.js'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { KnowledgeLibraryPort } from '../domain/ports/knowledge-library.port.js'
import { KnowledgeType } from '../domain/types/knowledge.type.js'
import { KnowledgeEnvironmentSchema } from './knowledge-environment.schema.js'

const SKILL_FILE_NAME = 'SKILL.md'
const FRONTMATTER_PATTERN = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/
const FILE_NOT_FOUND_CODES = ['ENOENT', 'ENOTDIR']

@Injectable()
export class KnowledgeMarkdownLibraryAdapter extends KnowledgeLibraryPort {
  private readonly libraryPath = path.resolve(process.cwd(), createEnvironment(KnowledgeEnvironmentSchema).KNOWLEDGE_PATH)

  // Sem cache de propósito: são poucos arquivos pequenos, e assim uma edição vale na próxima execução, sem reiniciar o app.
  async findOneById(knowledgeId: string): Promise<KnowledgeType | undefined> {
    const markdown = (await readFileIfExists(this.buildDocumentPath(knowledgeId))) ?? (await readFileIfExists(this.buildSkillPath(knowledgeId)))
    if (markdown === undefined) return undefined
    const content = extractContent(markdown)
    this.validateContent(knowledgeId, content)
    return { id: knowledgeId, content }
  }

  private buildDocumentPath(knowledgeId: string): string {
    return path.join(this.libraryPath, `${knowledgeId}.md`)
  }

  private buildSkillPath(knowledgeId: string): string {
    return path.join(this.libraryPath, knowledgeId, SKILL_FILE_NAME)
  }

  private validateContent(knowledgeId: string, content: string): void {
    if (content) return
    throw new DomainException('find-knowledge', 'empty knowledge', `knowledge '${knowledgeId}' has no content`, ExceptionStatusEnum.UNPROCESSABLE)
  }
}

// O frontmatter (name/description do padrão Agent Skills) serve para catalogar; o agente só precisa do corpo.
function extractContent(markdown: string): string {
  return markdown.replace(FRONTMATTER_PATTERN, '').trim()
}

async function readFileIfExists(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, 'utf8')
  } catch (error) {
    if (isFileNotFound(error)) return undefined
    throw error
  }
}

function isFileNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && FILE_NOT_FOUND_CODES.includes(String(error.code))
}

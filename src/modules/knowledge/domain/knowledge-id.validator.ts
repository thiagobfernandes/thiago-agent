import { ExceptionStatusEnum } from '../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../shared/domain/exceptions/domain.exception.js'

// Só segmentos em kebab-case separados por '/': sem '..', caminho absoluto ou extensão, o id nunca aponta para fora da biblioteca.
const KNOWLEDGE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)+$/

export function validateKnowledgeId(knowledgeId: string): void {
  if (KNOWLEDGE_ID_PATTERN.test(knowledgeId)) return
  throw new DomainException(
    'find-knowledge',
    'invalid knowledge id',
    `'${knowledgeId}' is not a valid knowledge id; expected '<category>/<name>' in kebab-case`,
    ExceptionStatusEnum.BAD_REQUEST,
  )
}

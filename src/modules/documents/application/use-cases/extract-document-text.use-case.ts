import path from 'node:path'
import { Injectable, Logger } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { DocumentExtractionFailureEnum } from '../../domain/enums/document-extraction-failure.enum.js'
import { DocumentKindEnum } from '../../domain/enums/document-kind.enum.js'
import { DocumentExtractionException } from '../../domain/exceptions/document-extraction.exception.js'
import { DocumentTextExtractorPort } from '../../domain/ports/document-text-extractor.port.js'
import type { DocumentTextOutputDTO, ExtractDocumentTextDTO } from '../dtos/extract-document-text.dto.js'

export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024
// Umas 40 páginas. Acima disso recusa: cortar em silêncio faria o agente trabalhar com meio documento.
export const DOCUMENT_MAX_CHARS = 100_000

const KIND_BY_EXTENSION: Readonly<Record<string, DocumentKindEnum>> = {
  '.pdf': DocumentKindEnum.PDF,
  '.docx': DocumentKindEnum.DOCX,
  '.txt': DocumentKindEnum.TEXT,
  '.md': DocumentKindEnum.TEXT,
}

@Injectable()
export class ExtractDocumentTextUseCase implements UseCasePort<ExtractDocumentTextDTO, DocumentTextOutputDTO> {
  private readonly logger = new Logger(ExtractDocumentTextUseCase.name)

  constructor(private readonly documentTextExtractor: DocumentTextExtractorPort) {}

  // O log leva só metadados: nome e texto do documento são conteúdo do usuário.
  async execute({ content, fileName }: ExtractDocumentTextDTO): Promise<DocumentTextOutputDTO> {
    const kind = KIND_BY_EXTENSION[path.extname(fileName).toLowerCase()]
    try {
      const text = await this.extractOrFail(content, kind)
      this.logger.log({ event: LogEventEnum.DOCUMENT_EXTRACTION_FINISHED, kind, bytes: content.length, chars: text.length })
      return { fileName, text }
    } catch (error) {
      const failure = error instanceof DocumentExtractionException ? error : new DocumentExtractionException(DocumentExtractionFailureEnum.UNAVAILABLE)
      this.logger.warn({ event: LogEventEnum.DOCUMENT_EXTRACTION_FAILED, reason: failure.reason, kind, bytes: content.length })
      throw failure
    }
  }

  private async extractOrFail(content: Buffer, kind: DocumentKindEnum | undefined): Promise<string> {
    if (!kind) throw new DocumentExtractionException(DocumentExtractionFailureEnum.UNSUPPORTED)
    if (content.length > DOCUMENT_MAX_BYTES) throw new DocumentExtractionException(DocumentExtractionFailureEnum.TOO_LARGE)
    const text = (await this.documentTextExtractor.extract(content, kind)).trim()
    if (!text) throw new DocumentExtractionException(DocumentExtractionFailureEnum.NO_TEXT)
    if (text.length > DOCUMENT_MAX_CHARS) throw new DocumentExtractionException(DocumentExtractionFailureEnum.TOO_LONG)
    return text
  }
}

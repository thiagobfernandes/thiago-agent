import { DocumentKindEnum } from '../enums/document-kind.enum.js'

export abstract class DocumentTextExtractorPort {
  // Falhas conhecidas saem como DocumentExtractionException com o motivo.
  abstract extract(content: Buffer, kind: DocumentKindEnum): Promise<string>
}

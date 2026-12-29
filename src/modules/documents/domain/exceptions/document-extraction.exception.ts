import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { DocumentExtractionFailureEnum } from '../enums/document-extraction-failure.enum.js'

// O detalhe é só o motivo: nunca carrega o conteúdo do documento nem a saída das ferramentas.
export class DocumentExtractionException extends DomainException {
  constructor(readonly reason: DocumentExtractionFailureEnum) {
    super(
      'extract-document-text',
      'document extraction failed',
      `document extraction failed: ${reason}`,
      reason === DocumentExtractionFailureEnum.UNAVAILABLE ? ExceptionStatusEnum.INTERNAL : ExceptionStatusEnum.UNPROCESSABLE,
    )
  }
}

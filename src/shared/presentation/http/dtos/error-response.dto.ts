import { DomainException } from '../../../domain/exceptions/domain.exception.js'

export class ErrorResponseDTO {
  statusCode: number
  identifier: string
  description: string
  message: string

  static fromDomainException(exception: DomainException): ErrorResponseDTO {
    const errorResponseDTO = new ErrorResponseDTO()
    errorResponseDTO.statusCode = exception.status
    errorResponseDTO.identifier = exception.identifier
    errorResponseDTO.description = exception.description
    errorResponseDTO.message = exception.detail
    return errorResponseDTO
  }
}

import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common'
import { FastifyReply } from 'fastify'
import { DomainException } from '../../../domain/exceptions/domain.exception.js'
import { LogEventEnum } from '../../../observability/logger/log-event.enum.js'
import { ErrorResponseDTO } from '../dtos/error-response.dto.js'

@Catch(DomainException)
export class DomainExceptionFilter implements ExceptionFilter<DomainException> {
  private readonly logger = new Logger(DomainExceptionFilter.name)

  catch(exception: DomainException, host: ArgumentsHost): void {
    const logFields = { event: LogEventEnum.DOMAIN_EXCEPTION, error: exception }
    // Mesmo critério do Logger.infer do innocenti: falha esperada (4xx) = warn, inesperada (5xx) = error.
    if (exception.status >= 500) {
      this.logger.error(logFields)
    } else {
      this.logger.warn(logFields)
    }
    const reply = host.switchToHttp().getResponse<FastifyReply>()
    void reply.status(exception.status).send(ErrorResponseDTO.fromDomainException(exception))
  }
}

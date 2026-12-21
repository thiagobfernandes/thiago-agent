import { Injectable, Logger, NestMiddleware } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { IncomingMessage, ServerResponse } from 'node:http'
import { CorrelationContext } from '../context/correlation-context.js'
import { LogEventEnum } from '../logger/log-event.enum.js'

export const REQUEST_ID_HEADER = 'x-request-id'
const REQUEST_ID_PATTERN = /^[\w-]{8,64}$/

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  private readonly logger = new Logger(RequestContextMiddleware.name)

  // No Fastify (middie) o `url` chega ao middleware sem o prefixo da rota; o caminho real está em `originalUrl`.
  use(request: IncomingMessage & { originalUrl?: string }, response: ServerResponse, next: () => void): void {
    const requestId = this.resolveRequestId(request.headers[REQUEST_ID_HEADER])
    const startedAt = Date.now()
    const route = { method: request.method, path: this.extractPath(request.originalUrl ?? request.url) }
    response.setHeader(REQUEST_ID_HEADER, requestId)

    CorrelationContext.run({ requestId }, () => {
      this.logger.log({ event: LogEventEnum.HTTP_REQUEST_STARTED, message: `--> ${route.method} ${route.path}` })
      response.once('finish', () => this.logFinishedRequest(route, response.statusCode, Date.now() - startedAt))
      next()
    })
  }

  private logFinishedRequest(route: { method?: string; path: string }, statusCode: number, durationMs: number): void {
    const logFields = { event: LogEventEnum.HTTP_REQUEST_FINISHED, message: `<-- ${route.method} ${route.path} ${statusCode} ${durationMs}ms` }
    if (statusCode >= 500) {
      this.logger.error(logFields)
      return
    }
    if (statusCode >= 400) {
      this.logger.warn(logFields)
      return
    }
    this.logger.log(logFields)
  }

  private resolveRequestId(requestIdHeader: string | string[] | undefined): string {
    return typeof requestIdHeader === 'string' && REQUEST_ID_PATTERN.test(requestIdHeader) ? requestIdHeader : randomUUID()
  }

  private extractPath(url: string | undefined): string {
    return (url ?? '').split('?')[0]
  }
}

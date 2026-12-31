import { timingSafeEqual } from 'node:crypto'
import { CanActivate, ExecutionContext, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import { createEnvironment } from '../../../../../shared/infrastructure/configuration/environment.configuration.js'
import { StudioEnvironmentSchema } from '../../../infrastructure/studio-environment.schema.js'

export const STUDIO_TOKEN_HEADER = 'x-studio-token'
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

// O app escuta em 0.0.0.0 por causa de outras rotas: a API do Studio só aceita conexão desta máquina e com o token.
// Usa o endereço do socket, não o X-Forwarded-For, que qualquer um forja.
@Injectable()
export class StudioAccessGuard implements CanActivate {
  private readonly expectedToken = Buffer.from(createEnvironment(StudioEnvironmentSchema).STUDIO_API_TOKEN)

  canActivate(executionContext: ExecutionContext): boolean {
    if (!this.expectedToken.length) throw new NotFoundException()
    const fastifyRequest = executionContext.switchToHttp().getRequest<FastifyRequest>()
    if (!LOOPBACK_ADDRESSES.has(fastifyRequest.raw.socket.remoteAddress ?? '')) throw new ForbiddenException()
    if (!this.isValidToken(fastifyRequest.headers[STUDIO_TOKEN_HEADER])) throw new UnauthorizedException()
    return true
  }

  // timingSafeEqual: comparação em tempo constante para não vazar o token por tempo de resposta.
  private isValidToken(receivedToken: unknown): boolean {
    if (typeof receivedToken !== 'string') return false
    const receivedTokenBuffer = Buffer.from(receivedToken)
    return receivedTokenBuffer.length === this.expectedToken.length && timingSafeEqual(receivedTokenBuffer, this.expectedToken)
  }
}

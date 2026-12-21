import { timingSafeEqual } from 'node:crypto'
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import { createEnvironment } from '../../../../../shared/infrastructure/configuration/environment.configuration.js'
import { TasksEnvironmentSchema } from '../../../infrastructure/tasks-environment.schema.js'

const API_KEY_HEADER = 'x-api-key'

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly expectedApiKey = Buffer.from(createEnvironment(TasksEnvironmentSchema).TASKS_API_KEY)

  canActivate(executionContext: ExecutionContext): boolean {
    const fastifyRequest = executionContext.switchToHttp().getRequest<FastifyRequest>()
    if (!this.isValidApiKey(fastifyRequest.headers[API_KEY_HEADER])) {
      throw new UnauthorizedException()
    }
    return true
  }

  // timingSafeEqual: comparação em tempo constante para não vazar a chave por tempo de resposta.
  private isValidApiKey(receivedApiKey: unknown): boolean {
    if (typeof receivedApiKey !== 'string') return false
    const receivedApiKeyBuffer = Buffer.from(receivedApiKey)
    return receivedApiKeyBuffer.length === this.expectedApiKey.length && timingSafeEqual(receivedApiKeyBuffer, this.expectedApiKey)
  }
}

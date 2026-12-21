import { setTimeout as sleep } from 'node:timers/promises'
import { Injectable, Logger } from '@nestjs/common'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { SlackEnvironmentSchema } from './slack-environment.schema.js'

const SLACK_API_URL = 'https://slack.com/api'
const RATE_LIMITED_STATUS = 429
const DEFAULT_RETRY_AFTER_SECONDS = 1
const AUTH_ERRORS = new Set(['invalid_auth', 'not_authed', 'account_inactive', 'token_revoked', 'token_expired', 'missing_scope'])

export type SlackResponseType = { ok: boolean; error?: string } & Record<string, unknown>

export type SlackParamsType = Record<string, string | number | boolean | undefined>

// Corpo form-urlencoded: todos os métodos usados aceitam, inclusive os de leitura.
@Injectable()
export class SlackWebApiClient {
  private readonly logger = new Logger(SlackWebApiClient.name)
  private readonly environment = createEnvironment(SlackEnvironmentSchema)

  async call(method: string, params: SlackParamsType = {}, token: string = this.environment.SLACK_BOT_TOKEN): Promise<SlackResponseType> {
    for (let attempt = 0; ; attempt++) {
      const response = await this.send(method, params, token)
      if (response.status === RATE_LIMITED_STATUS && attempt < this.environment.SLACK_MAX_RETRIES) {
        await this.waitRetryAfter(method, response, attempt)
        continue
      }
      return this.parseOrFail(method, response)
    }
  }

  private async send(method: string, params: SlackParamsType, token: string): Promise<Response> {
    const body = new URLSearchParams(
      Object.entries(params)
        .filter((entry): entry is [string, string | number | boolean] => entry[1] !== undefined)
        .map(([name, value]) => [name, String(value)]),
    )
    return fetch(`${SLACK_API_URL}/${method}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(this.environment.SLACK_TIMEOUT_MS),
    })
  }

  // O Slack informa quantos segundos esperar no Retry-After.
  private async waitRetryAfter(method: string, response: Response, attempt: number): Promise<void> {
    const retryAfterSeconds = Number(response.headers.get('retry-after')) || DEFAULT_RETRY_AFTER_SECONDS
    this.logger.warn({ event: LogEventEnum.SLACK_REQUEST_RETRY, method, attempt: attempt + 1, retryAfterSeconds })
    await sleep(retryAfterSeconds * 1_000)
  }

  private async parseOrFail(method: string, response: Response): Promise<SlackResponseType> {
    const slackResponse = (await response.json().catch(() => ({ ok: false, error: `http_${response.status}` }))) as SlackResponseType
    if (slackResponse.ok) return slackResponse
    const errorCode = slackResponse.error ?? `http_${response.status}`
    const description = AUTH_ERRORS.has(errorCode) ? 'slack authentication failed' : 'slack request failed'
    throw new DomainException(`slack-${method}`, description, `${method}: ${errorCode}`, ExceptionStatusEnum.INTERNAL)
  }
}

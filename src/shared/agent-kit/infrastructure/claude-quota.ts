import { query, USAGE_LIMIT_ERROR_PREFIXES } from '@anthropic-ai/claude-agent-sdk'
import type { Options, SDKControlGetUsageResponse, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'

export class ClaudeQuotaExhausted extends Error {
  constructor(readonly resetsAt?: Date) {
    super('Claude usage limit reached')
  }
}

// O SDK manda resetsAt em segundos; aceita milissegundos também, por segurança.
export function extractRejectionResetsAt(message: SDKMessage): Date | undefined {
  if (message.type !== 'rate_limit_event' || !message.rate_limit_info.resetsAt) return undefined
  const resetsAt = message.rate_limit_info.resetsAt
  return new Date(resetsAt < 1e12 ? resetsAt * 1000 : resetsAt)
}

export function reportsQuotaRejection(message: SDKMessage): boolean {
  if (message.type === 'rate_limit_event') return message.rate_limit_info.status === 'rejected'
  if (message.type === 'assistant') return message.error === 'rate_limit'
  return (
    message.type === 'result' &&
    message.subtype === 'success' &&
    message.is_error &&
    (message.api_error_status === 429 || USAGE_LIMIT_ERROR_PREFIXES.some((prefix) => message.result.startsWith(prefix)))
  )
}

export function planExhausted(usage: SDKControlGetUsageResponse, model: string): boolean {
  return findExhaustedWindows(usage, model).length > 0
}

// Com mais de uma janela esgotada, vale a que libera por último.
export function findPlanResetsAt(usage: SDKControlGetUsageResponse, model: string): Date | undefined {
  const resets = findExhaustedWindows(usage, model)
    .map((window) => (window.resets_at ? Date.parse(window.resets_at) : NaN))
    .filter((time) => !Number.isNaN(time))
  return resets.length ? new Date(Math.max(...resets)) : undefined
}

function findExhaustedWindows(usage: SDKControlGetUsageResponse, model: string) {
  const limits = usage.rate_limits
  if (!usage.rate_limits_available || !limits || limits.extra_usage?.is_enabled) return []
  const modelWindow = model.includes('opus') ? limits.seven_day_opus : model.includes('sonnet') ? limits.seven_day_sonnet : undefined
  return [limits.five_hour, limits.seven_day, modelWindow].filter(
    (window): window is NonNullable<typeof window> =>
      window?.utilization != null && window.utilization >= 100 && (!window.resets_at || Date.parse(window.resets_at) > Date.now()),
  )
}

// O prompt só entra na sessão depois da leitura de /usage. Se ela estiver indisponível,
// a própria resposta do provedor ainda pode sinalizar a rejeição da chamada.
export async function* queryAfterQuotaCheck(prompt: string, options: Options) {
  let release!: (send: boolean) => void
  const gate = new Promise<boolean>((resolve) => {
    release = resolve
  })
  async function* input(): AsyncGenerator<SDKUserMessage> {
    if (await gate) yield { type: 'user', session_id: '', parent_tool_use_id: null, message: { role: 'user', content: prompt } }
  }
  const session = query({ prompt: input(), options })
  let timer: NodeJS.Timeout | undefined
  try {
    const timeout = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), 3000)
    })
    const usage = await Promise.race([
      timeout,
      session.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }).catch(() => undefined),
    ])
    if (usage && planExhausted(usage, options.model ?? '')) throw new ClaudeQuotaExhausted(findPlanResetsAt(usage, options.model ?? ''))
    release(true)
    yield* session
  } finally {
    clearTimeout(timer)
    release(false)
    session.close()
  }
}

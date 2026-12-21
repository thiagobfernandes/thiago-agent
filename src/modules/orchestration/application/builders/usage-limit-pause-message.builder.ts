// Margem depois da liberação informada pelo provedor, e espera quando ele não informa o horário.
export const USAGE_LIMIT_RESUME_MARGIN_MS = 60_000
export const USAGE_LIMIT_UNKNOWN_RESET_RETRY_MS = 30 * 60_000

const PAUSE_TIME_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  hourCycle: 'h23',
})

export function buildUsageLimitResumeAt(resetsAt: Date | undefined, now: Date): Date {
  if (!resetsAt || resetsAt.getTime() <= now.getTime()) return new Date(now.getTime() + USAGE_LIMIT_UNKNOWN_RESET_RETRY_MS)
  return new Date(resetsAt.getTime() + USAGE_LIMIT_RESUME_MARGIN_MS)
}

export function buildUsageLimitPauseText(resetsAt: Date | undefined, now: Date, taskCode?: string): string {
  const prefix = taskCode ? `[${taskCode}] ` : ''
  const when =
    resetsAt && resetsAt.getTime() > now.getTime()
      ? `às ${formatPauseTime(buildUsageLimitResumeAt(resetsAt, now))}`
      : 'assim que o limite liberar (confiro a cada 30 min)'
  return `${prefix}Bati no limite de uso do modelo no meio da tarefa. Ela ficou pausada, sem perder o que já foi feito, e eu retomo sozinho de onde parou ${when}.`
}

function formatPauseTime(date: Date): string {
  const parts = PAUSE_TIME_FORMAT.formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((datePart) => datePart.type === type)?.value ?? ''
  return `${part('hour')}:${part('minute')} do dia ${part('day')}/${part('month')}`
}

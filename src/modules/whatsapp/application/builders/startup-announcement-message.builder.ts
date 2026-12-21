import { ASSISTANT_NAME } from '../../../agents/index.js'

const STARTUP_ANNOUNCEMENT_LOCALE = 'pt-BR'
const STARTUP_ANNOUNCEMENT_TIME_ZONE = 'America/Sao_Paulo'

type StartupDatePartType = 'hour' | 'minute' | 'day' | 'month'

const startupDateFormat = new Intl.DateTimeFormat(STARTUP_ANNOUNCEMENT_LOCALE, {
  timeZone: STARTUP_ANNOUNCEMENT_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  hourCycle: 'h23',
})

export function buildStartupAnnouncementText(date: Date): string {
  const startupDateParts = extractStartupDateParts(date)
  return `${ASSISTANT_NAME} trouxe a salada de fruta e está on-line às ${startupDateParts.hour}:${startupDateParts.minute} do dia ${startupDateParts.day}/${startupDateParts.month}`
}

function extractStartupDateParts(date: Date): Record<StartupDatePartType, string> {
  const dateParts = startupDateFormat.formatToParts(date)
  const findDatePart = (datePartType: StartupDatePartType): string => dateParts.find((datePart) => datePart.type === datePartType)?.value ?? ''
  return { hour: findDatePart('hour'), minute: findDatePart('minute'), day: findDatePart('day'), month: findDatePart('month') }
}

const CODEX_USAGE_LIMIT_PATTERN = /usage limit/i
// O Codex escreve o horário local da máquina: "try again at 4:09 AM" ou, quando passa do dia, "try again at Jan 3rd, 2027 4:09 AM".
const CODEX_RESET_AT_PATTERN = /try again at (?:([A-Z][a-z]{2,8}) (\d{1,2})(?:st|nd|rd|th)?,? (\d{4}) )?(\d{1,2}):(\d{2}) ?([AP]M)/i
const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] as const
const HOURS_PER_HALF_DAY = 12

export function isCodexUsageLimit(error: unknown): error is Error {
  return error instanceof Error && CODEX_USAGE_LIMIT_PATTERN.test(error.message)
}

export function extractCodexResetsAt(message: string, now: Date): Date | undefined {
  const match = CODEX_RESET_AT_PATTERN.exec(message)
  if (!match) return undefined
  const [, monthName, day, year, hour, minute, meridiem] = match
  const hours = toTwentyFourHour(Number(hour), meridiem)
  if (monthName && day && year) return buildDatedReset({ monthName, day: Number(day), year: Number(year), hours, minutes: Number(minute) })
  return buildNextOccurrence(now, hours, Number(minute))
}

function toTwentyFourHour(hour: number, meridiem: string): number {
  const isAfternoon = meridiem.toUpperCase() === 'PM'
  return (hour % HOURS_PER_HALF_DAY) + (isAfternoon ? HOURS_PER_HALF_DAY : 0)
}

function buildDatedReset(props: { monthName: string; day: number; year: number; hours: number; minutes: number }): Date | undefined {
  const month = MONTH_NAMES.findIndex((monthPrefix) => props.monthName.toLowerCase().startsWith(monthPrefix))
  if (month < 0) return undefined
  return new Date(props.year, month, props.day, props.hours, props.minutes)
}

function buildNextOccurrence(now: Date, hours: number, minutes: number): Date {
  const resetsAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes)
  if (resetsAt.getTime() <= now.getTime()) resetsAt.setDate(resetsAt.getDate() + 1)
  return resetsAt
}

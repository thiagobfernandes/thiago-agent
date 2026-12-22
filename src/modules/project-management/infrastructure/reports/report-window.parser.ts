import type { ReportWindowType } from './demand-cost-report.type.js'

const DEFAULT_WINDOW_DAYS = 7
const DAY_MS = 86_400_000
const DATE_ARGUMENT = /^--(from|to)=(\d{4}-\d{2}-\d{2})$/

// Datas em UTC, intervalo [from, to): duas janelas comparáveis têm a mesma duração e começam no mesmo dia da semana.
export function parseReportWindow(args: string[], now: Date): ReportWindowType {
  const dates = new Map<string, Date>()
  for (const argument of args) {
    const match = DATE_ARGUMENT.exec(argument)
    if (!match) throw new Error(`Argumento inválido: ${argument}. Use --from=AAAA-MM-DD e --to=AAAA-MM-DD.`)
    dates.set(match[1], new Date(`${match[2]}T00:00:00Z`))
  }
  const to = dates.get('to') ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
  const from = dates.get('from') ?? new Date(to.getTime() - DEFAULT_WINDOW_DAYS * DAY_MS)
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) throw new Error('Janela inválida: --from precisa ser antes de --to.')
  return { from, to }
}

// O "hoje" do plano segue o relógio do dono, em São Paulo, e não o UTC do servidor.
const PLAN_DATE_TIME_ZONE = 'America/Sao_Paulo'

// 'en-CA' formata como YYYY-MM-DD.
const planDateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: PLAN_DATE_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })

/** Data do plano ('YYYY-MM-DD') do instante informado, no fuso de São Paulo. */
export function toPlanDate(date: Date): string {
  return planDateFormat.format(date)
}

/** Dia seguinte a uma data de plano ('YYYY-MM-DD'), sem depender de fuso. */
export function nextPlanDate(planDate: string): string {
  const [year, month, day] = planDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}

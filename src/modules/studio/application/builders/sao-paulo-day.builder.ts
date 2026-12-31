const SAO_PAULO_OFFSET = '-03:00'

// "Hoje" do painel é o dia de São Paulo (sem horário de verão desde 2019), não o do servidor.
export function buildSaoPauloDayStart(now: Date): Date {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  return new Date(`${day}T00:00:00${SAO_PAULO_OFFSET}`)
}

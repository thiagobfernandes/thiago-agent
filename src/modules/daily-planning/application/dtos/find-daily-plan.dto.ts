export type FindDailyPlanDTO = {
  requesterId: string
  /** Instante que define o "hoje" em São Paulo. Padrão: agora. */
  referenceDate?: Date
}

import { DailyPlanItemStatusEnum } from '../../domain/enums/daily-plan-item-status.enum.js'
import { CarryOverDailyPlanOutputDTO } from '../dtos/carry-over-daily-plan-output.dto.js'
import { DailyPlanOutputDTO } from '../dtos/daily-plan-output.dto.js'

export type DailyPlanDayLabelType = 'hoje' | 'amanhã'

const STATUS_MARK: Record<DailyPlanItemStatusEnum, string> = {
  [DailyPlanItemStatusEnum.DONE]: '✅',
  [DailyPlanItemStatusEnum.PENDING]: '⬜',
}

/** Mensagem de WhatsApp com o plano numerado; os números são os que o dono usa para marcar como feito. */
export function buildDailyPlanMessage(dailyPlanOutputDTO: DailyPlanOutputDTO, dayLabel: DailyPlanDayLabelType = 'hoje'): string {
  const formattedDate = formatPlanDate(dailyPlanOutputDTO.planDate)
  if (dailyPlanOutputDTO.items.length === 0) {
    return `Seu plano de ${dayLabel} (${formattedDate}) está vazio. Me diz o que você vai fazer que eu organizo.`
  }
  const lines = dailyPlanOutputDTO.items.map((item) => `${item.position}. ${STATUS_MARK[item.status]} ${item.text}`)
  return [`Plano de ${dayLabel} (${formattedDate}):`, ...lines].join('\n')
}

export function buildCarryOverMessage(carryOverDailyPlanOutputDTO: CarryOverDailyPlanOutputDTO): string {
  const { movedCount, dailyPlan } = carryOverDailyPlanOutputDTO
  if (movedCount === 0) return 'Não havia nada pendente hoje para passar para amanhã.'
  const summary = movedCount === 1 ? 'Passei 1 item pendente para amanhã.' : `Passei ${movedCount} itens pendentes para amanhã.`
  return `${summary}\n\n${buildDailyPlanMessage(dailyPlan, 'amanhã')}`
}

// 'YYYY-MM-DD' → 'DD/MM', sem passar por Date para não sofrer com fuso.
function formatPlanDate(planDate: string): string {
  const [, month, day] = planDate.split('-')
  return `${day}/${month}`
}

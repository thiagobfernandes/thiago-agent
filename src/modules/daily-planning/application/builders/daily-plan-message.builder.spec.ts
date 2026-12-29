import { DailyPlanItemStatusEnum } from '../../domain/enums/daily-plan-item-status.enum.js'
import { buildCarryOverMessage, buildDailyPlanMessage } from './daily-plan-message.builder.js'

const dailyPlan = {
  planDate: '2026-12-22',
  items: [
    { position: 1, text: 'Academia', status: DailyPlanItemStatusEnum.DONE },
    { position: 2, text: 'Mercado', status: DailyPlanItemStatusEnum.PENDING },
  ],
}

describe('daily plan message builder', () => {
  it('should list the numbered items with their status when the plan has items', () => {
    expect(buildDailyPlanMessage(dailyPlan)).toBe('Plano de hoje (22/12):\n1. ✅ Academia\n2. ⬜ Mercado')
  })

  it('should say the plan is empty when there is nothing planned', () => {
    expect(buildDailyPlanMessage({ planDate: '2026-12-22', items: [] })).toBe(
      'Seu plano de hoje (22/12) está vazio. Me diz o que você vai fazer que eu organizo.',
    )
  })

  it('should show the tomorrow plan with the moved count when items were carried over', () => {
    const message = buildCarryOverMessage({ movedCount: 1, dailyPlan: { planDate: '2026-12-23', items: [{ ...dailyPlan.items[1], position: 1 }] } })

    expect(message).toBe('Passei 1 item pendente para amanhã.\n\nPlano de amanhã (23/12):\n1. ⬜ Mercado')
  })

  it('should say there was nothing to move when no item was pending', () => {
    expect(buildCarryOverMessage({ movedCount: 0, dailyPlan: { planDate: '2026-12-23', items: [] } })).toBe(
      'Não havia nada pendente hoje para passar para amanhã.',
    )
  })
})

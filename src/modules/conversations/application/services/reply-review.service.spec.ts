import { ConversationActionEnum, ConversationIntentEnum, type ConversationDecisionType } from '../../../agents/index.js'
import { ArgosService } from '../../../argos/index.js'
import { ArgosReviewInMemoryRepository } from '../../../argos/infrastructure/persistence/argos-review.in-memory.repository.js'
import type { ExecutionDiagnosticsService } from '../../../execution-health/index.js'
import type { OutboxService } from '../../../../shared/outbox/index.js'
import { ReplyReviewService } from './reply-review.service.js'

const statusReply = (reply: string): ConversationDecisionType => ({ action: ConversationActionEnum.REPLY, intent: ConversationIntentEnum.STATUS, reply })
const VAGUE = 'A ORB-045 está em andamento.'

function setup(mode: string) {
  vi.stubEnv('ARGOS_MODE', mode)
  const repository = new ArgosReviewInMemoryRepository()
  const diagnostics = { findCondition: async () => 'orphan', describeTask: async () => 'ORB-045 travada' } as unknown as ExecutionDiagnosticsService
  const service = new ReplyReviewService(new ArgosService(repository, {} as OutboxService), diagnostics)
  const review = (askAgain: (note: string) => Promise<ConversationDecisionType | undefined>, decision = statusReply(VAGUE)) =>
    service.reviewReply({ subjectId: 'm1', conversationId: 'c1', question: 'como está a ORB-045?', decision, professional: false, askAgain })
  return { review, repository }
}

describe('ReplyReviewService', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('asks James again with a note that is not the owner and keeps only the text of the new round', async () => {
    const { review } = setup('AUTO_REVIEW')
    const askAgain = vi.fn(async () => ({ ...statusReply('Nada rodando na ORB-045: a execução ficou sem job.'), demandCode: 'ORB-999' }))
    const decision = await review(askAgain)
    expect(decision).toEqual(statusReply('Nada rodando na ORB-045: a execução ficou sem job.'))
    expect(askAgain).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Não é mensagem do dono'))
  })

  it('stops after two follow-ups and shows the official record next to the claim', async () => {
    const { review } = setup('AUTO_REVIEW')
    let round = 0
    const askAgain = vi.fn(async () => statusReply(VAGUE + ' Versão ' + ++round))
    const decision = await review(askAgain)
    expect(askAgain).toHaveBeenCalledTimes(2)
    expect(decision.reply).toContain('Vale o registro')
  })

  it('ignores a new round that tries to act', async () => {
    const { review } = setup('AUTO_REVIEW')
    const decision = await review(async () => ({ action: ConversationActionEnum.EXECUTE, intent: ConversationIntentEnum.APPROVE, reply: 'Aprovado' }))
    expect(decision.action).toBe(ConversationActionEnum.REPLY)
    expect(decision.reply).toContain(VAGUE)
  })

  it('only records in shadow mode', async () => {
    const { review, repository } = setup('SHADOW')
    const askAgain = vi.fn()
    expect((await review(askAgain)).reply).toBe(VAGUE)
    await vi.waitFor(() => expect(repository.reviews).toHaveLength(1))
    expect(askAgain).not.toHaveBeenCalled()
  })

  it('does not touch plans, approvals or anything when off', async () => {
    const plan: ConversationDecisionType = { action: ConversationActionEnum.PROPOSE_PLAN, intent: ConversationIntentEnum.REQUEST, reply: 'Plano' }
    const active = setup('AUTO_REVIEW')
    expect(await active.review(vi.fn(), plan)).toBe(plan)
    const off = setup('OFF')
    await off.review(vi.fn())
    expect([active.repository.reviews, off.repository.reviews]).toEqual([[], []])
  })
})

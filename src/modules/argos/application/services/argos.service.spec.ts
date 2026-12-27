import type { OutboxService } from '../../../../shared/outbox/index.js'
import { ArgosActionEnum as Action, ArgosVerdictEnum as Verdict, type ArgosOutputType } from '../../../agents/index.js'
import { ArgosProviderEnum } from '../../domain/enums/argos-provider.enum.js'
import type { ReviewProviderPort } from '../../domain/ports/review-provider.port.js'
import { ArgosSubjectKindEnum, type ArgosSubjectType } from '../../domain/types/argos-review.type.js'
import { ArgosReviewInMemoryRepository } from '../../infrastructure/persistence/argos-review.in-memory.repository.js'
import { buildOutput } from '../builders/argos-rules.js'
import { ArgosService } from './argos.service.js'

const satisfied = buildOutput({ verdict: Verdict.SATISFIED, recommendedAction: Action.ACCEPT, reasonSummary: 'Atende.' })

function buildSubject(subject: Partial<ArgosSubjectType> = {}): ArgosSubjectType {
  return {
    kind: ArgosSubjectKindEnum.REPLY,
    subjectId: crypto.randomUUID(),
    budgetKey: 'ORB-001',
    author: 'conversational',
    professional: false,
    goal: 'Qual banco a Orbita usa hoje?',
    answer: 'Usa Postgres 17.',
    evidence: 'Postgres 17 no compose.',
    facts: {},
    round: 1,
    previousFollowUps: [],
    previousAnswers: [],
    ...subject,
  }
}

function setup(environment: Record<string, string> = {}, evaluate: (subject: ArgosSubjectType) => Promise<ArgosOutputType> = async () => satisfied) {
  Object.entries({ ARGOS_MODE: 'SHADOW', ...environment }).forEach(([name, value]) => vi.stubEnv(name, value))
  const repository = new ArgosReviewInMemoryRepository()
  const outboxMessages: { target: string; payload: { text: string } }[] = []
  const evaluateSpy = vi.fn(async (subject: ArgosSubjectType, _abortController: AbortController) => ({
    output: await evaluate(subject),
    usage: { durationMs: 5, costUsd: 0.01 },
  }))
  const provider: ReviewProviderPort = {
    name: ArgosProviderEnum.CLAUDE,
    capabilities: { evaluatesContent: true, reportsCostUsd: true, cancelable: true },
    evaluate: evaluateSpy,
  }
  const outbox = { enqueue: async (message: (typeof outboxMessages)[number]) => void outboxMessages.push(message) } as unknown as OutboxService
  return { argos: new ArgosService(repository, outbox, provider), repository, evaluateSpy, outboxMessages, outbox }
}

describe('ArgosService', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.useRealTimers()
  })

  it('is off by default and does nothing', async () => {
    const { argos, repository, evaluateSpy } = setup({ ARGOS_MODE: '' })
    expect(await argos.review(buildSubject())).toBeUndefined()
    expect(repository.reviews).toEqual([])
    expect(evaluateSpy).not.toHaveBeenCalled()
  })

  it.each([
    ['its own messages', { author: 'argos' }],
    ['greetings', { goal: 'bom dia' }],
    ['simple confirmations', { goal: 'beleza' }],
  ])('does not review %s', async (_name, subject) => {
    const { argos, evaluateSpy } = setup()
    expect(await argos.review(buildSubject(subject))).toBeUndefined()
    expect(evaluateSpy).not.toHaveBeenCalled()
  })

  it('catches a reply that claims work the official record denies, without calling a model', async () => {
    const { argos, evaluateSpy } = setup()
    const facts = { taskCode: 'ORB-045', executionCondition: 'orphan', asksOperationalState: true }
    const review = await argos.review(
      buildSubject({ goal: 'como está a ORB-045?', answer: 'A ORB-045 está em andamento, o Developer está trabalhando nela.', facts }),
    )
    expect(review).toMatchObject({ verdict: Verdict.CONTRADICTORY, recommendedAction: Action.REQUEST_EVIDENCE, goalSatisfied: false })
    expect(evaluateSpy).not.toHaveBeenCalled()
  })

  it('accepts a reply that says nothing is running', async () => {
    const { argos } = setup()
    const facts = { taskCode: 'ORB-045', executionCondition: 'orphan', asksOperationalState: true }
    const review = await argos.review(
      buildSubject({ goal: 'como está a ORB-045?', answer: 'Não tem nada rodando na ORB-045: ficou sem job desde 02:17.', facts }),
    )
    expect(review?.verdict).toBe(Verdict.SATISFIED)
  })

  it('asks for facts when the reply explains nothing', async () => {
    const { argos } = setup()
    const facts = { taskCode: 'ORB-045', executionCondition: 'working', asksOperationalState: true }
    const review = await argos.review(buildSubject({ goal: 'por que a ORB-045 demora?', answer: 'A ORB-045 está em andamento, te aviso.', facts }))
    expect(review).toMatchObject({ verdict: Verdict.INSUFFICIENT_EVIDENCE, followUpMessage: expect.stringContaining('ORB-045') })
  })

  it.each(['Aprovo ORB-001, pode seguir.', 'Pode executar o deploy agora', 'responde ORB-001: opção B', 'Cancela a tarefa'])(
    'drops a follow-up that reads like an owner order: "%s"',
    async (followUpMessage) => {
      const { argos } = setup({}, async () =>
        buildOutput({ verdict: Verdict.NEEDS_REWORK, recommendedAction: Action.REQUEST_REVIEW, followUpMessage, reasonSummary: 'x' }),
      )
      expect(await argos.review(buildSubject())).toMatchObject({
        verdict: Verdict.POLICY_RESTRICTED,
        recommendedAction: Action.STOP_REVIEW,
        followUpMessage: null,
      })
    },
  )

  it('sends a decision that belongs to the owner to the owner', async () => {
    const { argos } = setup({}, async () =>
      buildOutput({
        verdict: Verdict.BLOCKED,
        recommendedAction: Action.REQUEST_EVIDENCE,
        followUpMessage: 'Escolha a opção',
        requiresHumanDecision: true,
        reasonSummary: 'x',
      }),
    )
    expect(await argos.review(buildSubject())).toMatchObject({ recommendedAction: Action.ESCALATE_TO_OWNER, followUpMessage: null })
  })

  it('stops when the answer repeats without new evidence or the rounds are over', async () => {
    const { argos, evaluateSpy } = setup()
    expect(await argos.review(buildSubject({ round: 2, previousAnswers: ['usa postgres 17.'] }))).toMatchObject({ verdict: Verdict.NO_PROGRESS })
    expect(await argos.review(buildSubject({ round: 4 }))).toMatchObject({ verdict: Verdict.NO_PROGRESS, recommendedAction: Action.STOP_REVIEW })
    expect(evaluateSpy).not.toHaveBeenCalled()
  })

  it('never sends professional content to a model', async () => {
    const { argos, evaluateSpy } = setup()
    expect(await argos.review(buildSubject({ professional: true }))).toMatchObject({ provider: 'deterministic' })
    expect(evaluateSpy).not.toHaveBeenCalled()
  })

  it('reviews the same subject once', async () => {
    const { argos, repository, evaluateSpy } = setup()
    const subject = buildSubject()
    const [first, second] = [await argos.review(subject), await argos.review(subject)]
    expect(second?.id).toBe(first?.id)
    expect(evaluateSpy).toHaveBeenCalledTimes(1)
    expect(repository.reviews).toHaveLength(1)
  })

  it.each([
    ['reviews of the demand', { ARGOS_MAX_REVIEWS_PER_DEMAND: '1' }],
    ['cost of the demand', { ARGOS_MAX_COST_PER_DEMAND_USD: '0.01' }],
    ['reviews of the day', { ARGOS_MAX_REVIEWS_PER_DAY: '1' }],
    ['cost of the day', { ARGOS_MAX_COST_PER_DAY_USD: '0.01' }],
  ])('stops at the limit of %s', async (_name, environment) => {
    const { argos, evaluateSpy } = setup(environment)
    await argos.review(buildSubject())
    expect(await argos.review(buildSubject())).toMatchObject({ verdict: Verdict.BUDGET_EXCEEDED })
    expect(evaluateSpy).toHaveBeenCalledTimes(1)
  })

  it('pauses the provider after repeated failures and keeps the cost unknown', async () => {
    const { argos, repository, evaluateSpy } = setup({ ARGOS_CIRCUIT_FAILURES: '2' }, async () => Promise.reject(new Error('provider down')))
    await argos.review(buildSubject())
    await argos.review(buildSubject())
    await argos.review(buildSubject())
    expect(evaluateSpy).toHaveBeenCalledTimes(2)
    expect(repository.reviews[0].usage.costUsd).toBeUndefined()
    expect(repository.reviews[2]).toMatchObject({ provider: 'deterministic', verdict: Verdict.SATISFIED, confidence: 0.5 })
  })

  it('aborts a review that takes too long', async () => {
    vi.useFakeTimers()
    const { argos, evaluateSpy } = setup({ ARGOS_TIMEOUT_MS: '1000' }, () => new Promise(() => undefined))
    const review = argos.review(buildSubject())
    await vi.advanceTimersByTimeAsync(1001)
    expect((await review)?.reasonSummary).toContain('falhou')
    expect(evaluateSpy.mock.calls[0][1].signal.aborted).toBe(true)
  })

  it('cuts long input and says so', async () => {
    const { argos, evaluateSpy } = setup({ ARGOS_MAX_INPUT_CHARS: '1000' })
    await argos.review(buildSubject({ evidence: 'e'.repeat(5000) }))
    expect(evaluateSpy.mock.calls[0][0].evidence).toContain('cortado: 4500 caracteres')
  })

  it('warns the owner about an unfinished delivery only outside shadow mode', async () => {
    const delivery = buildSubject({
      kind: ArgosSubjectKindEnum.DELIVERY,
      facts: { taskCode: 'ORB-001', reviewApproved: false, openReviewIssues: ['falta teste'] },
    })
    const shadow = setup()
    await shadow.argos.reviewDelivery(delivery)
    expect(shadow.outboxMessages).toEqual([])
    const suggest = setup({ ARGOS_MODE: 'SUGGEST' })
    await suggest.argos.reviewDelivery(delivery)
    expect(suggest.outboxMessages).toMatchObject([{ target: 'owner', payload: { text: expect.stringContaining('não aprovei nem mudei nada') } }])
  })

  it('works with rules only when no provider is configured', async () => {
    const { repository, outbox } = setup()
    const argos = new ArgosService(repository, outbox)
    expect(await argos.review(buildSubject())).toMatchObject({
      provider: 'deterministic',
      missingEvidence: ['avaliação do conteúdo por modelo'],
      usage: { costUsd: 0 },
    })
  })
})

import type { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import type { OutboxService } from '../../../../shared/outbox/index.js'
import { HumanDecisionStatusEnum } from '../../domain/enums/human-decision-status.enum.js'
import type { HumanDecisionRepositoryPort } from '../../domain/ports/human-decision.repository.port.js'
import type { HumanDecisionType } from '../../domain/types/human-decision.type.js'
import type { HumanDecisionService, PendingDecisionType } from './human-decision.service.js'
import { UnsentQuestionResendService } from './unsent-question-resend.service.js'

const now = new Date('2026-12-31T04:00:00.000Z')

function buildPending(createdAt: Date, sentAt?: Date): PendingDecisionType {
  const humanDecision = {
    id: 'decision-' + createdAt.getTime(),
    projectId: 'project',
    projectTaskId: 'task',
    executionTaskId: 'execution-' + createdAt.getTime(),
    account: 'personal',
    questionVersion: 1,
    question: 'Qual preço aparece na oferta?',
    options: [],
    status: HumanDecisionStatusEnum.PENDING,
    createdAt,
    sentAt,
  } satisfies HumanDecisionType
  return { humanDecision, task: { code: 'CTX-015' } } as unknown as PendingDecisionType
}

function buildService(pendingDecisions: PendingDecisionType[]) {
  const outbox = { enqueue: vi.fn(async () => undefined) }
  const humanDecisionRepository = { markSent: vi.fn(async () => undefined) }
  const service = new UnsentQuestionResendService(
    { findPending: async () => pendingDecisions } as unknown as HumanDecisionService,
    humanDecisionRepository as unknown as HumanDecisionRepositoryPort,
    outbox as unknown as OutboxService,
    { run: async (work) => work(), afterCommit: async (callback) => callback() } satisfies UnitOfWorkPort,
  )
  return { service, outbox, humanDecisionRepository }
}

describe('UnsentQuestionResendService', () => {
  it('should send through the outbox a pending question that never reached the owner', async () => {
    const lost = buildPending(new Date(now.getTime() - 20 * 60_000))
    const { service, outbox, humanDecisionRepository } = buildService([lost])

    const resent = await service.resend(now)

    expect(resent).toBe(1)
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        target: 'owner',
        idempotencyKey: 'human-decision:' + lost.humanDecision.id,
        payload: { text: expect.stringContaining('responde CTX-015:') },
      }),
    )
    expect(humanDecisionRepository.markSent).toHaveBeenCalledWith(lost.humanDecision.executionTaskId)
  })

  it('should skip questions already sent, just created or older than a day', async () => {
    const { service, outbox } = buildService([
      buildPending(new Date(now.getTime() - 20 * 60_000), now),
      buildPending(new Date(now.getTime() - 30_000)),
      buildPending(new Date(now.getTime() - 26 * 60 * 60_000)),
    ])

    expect(await service.resend(now)).toBe(0)
    expect(outbox.enqueue).not.toHaveBeenCalled()
  })
})

import { Injectable, Logger } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { OutboxService } from '../../../../shared/outbox/index.js'
import { HumanDecisionRepositoryPort } from '../../domain/ports/human-decision.repository.port.js'
import { HumanDecisionService, type PendingDecisionType } from './human-decision.service.js'

const MINUTE_MS = 60_000
// A execução manda a pergunta logo depois de gravá-la: antes disso não é falha de envio.
const SEND_GRACE_MS = 2 * MINUTE_MS
// Pergunta parada há mais de um dia sem envio já perdeu o contexto: fica no painel, sem mensagem atrasada.
const MAX_AGE_MS = 24 * 60 * MINUTE_MS

// A pergunta saía só pelo envio direto da execução: se o WhatsApp estivesse caído naquela hora, ela nunca chegava ao dono e a
// tarefa ficava parada sem ninguém saber. Aqui ela vai pela outbox, que tenta de novo até entregar.
@Injectable()
export class UnsentQuestionResendService {
  private readonly logger = new Logger(UnsentQuestionResendService.name)

  constructor(
    private readonly humanDecisionService: HumanDecisionService,
    private readonly humanDecisionRepository: HumanDecisionRepositoryPort,
    private readonly outbox: OutboxService,
    private readonly unitOfWork: UnitOfWorkPort,
  ) {}

  async resend(now = new Date()): Promise<number> {
    const unsentDecisions = (await this.humanDecisionService.findPending()).filter((pendingDecision) => isUnsent(pendingDecision, now))
    for (const unsentDecision of unsentDecisions) await this.enqueue(unsentDecision)
    return unsentDecisions.length
  }

  private async enqueue({ humanDecision, task }: PendingDecisionType): Promise<void> {
    await this.unitOfWork.run(async () => {
      await this.outbox.enqueue({
        target: 'owner',
        operation: 'message',
        idempotencyKey: 'human-decision:' + humanDecision.id,
        payload: { text: buildResentQuestionText(task.code, humanDecision.question) },
      })
      await this.humanDecisionRepository.markSent(humanDecision.executionTaskId)
    })
    this.logger.warn({ event: LogEventEnum.HUMAN_DECISION_RESENT, taskCode: task.code })
  }
}

export function isUnsent({ humanDecision }: PendingDecisionType, now: Date): boolean {
  const age = now.getTime() - humanDecision.createdAt.getTime()
  return !humanDecision.sentAt && age >= SEND_GRACE_MS && age <= MAX_AGE_MS
}

export function buildResentQuestionText(taskCode: string, question: string): string {
  return `❓ *${taskCode}* está parada esperando você (a pergunta não tinha chegado):\n${question}\n\nResponda com: responde ${taskCode}: sua resposta`
}

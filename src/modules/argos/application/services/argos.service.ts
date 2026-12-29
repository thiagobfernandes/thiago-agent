import { createHash, randomUUID } from 'node:crypto'
import { Injectable, Logger, Optional } from '@nestjs/common'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { OutboxService } from '../../../../shared/outbox/index.js'
import { ArgosActionEnum as Action, ArgosVerdictEnum as Verdict, type ArgosOutputType } from '../../../agents/index.js'
import { ArgosModeEnum } from '../../domain/enums/argos-mode.enum.js'
import { ArgosProviderEnum } from '../../domain/enums/argos-provider.enum.js'
import { ArgosReviewRepositoryPort } from '../../domain/ports/argos-review.repository.port.js'
import { ReviewProviderPort } from '../../domain/ports/review-provider.port.js'
import { type ArgosReviewType, ArgosSubjectKindEnum, type ArgosSubjectType, type ArgosUsageType } from '../../domain/types/argos-review.type.js'
import { ArgosEnvironmentSchema } from '../../infrastructure/argos-environment.schema.js'
import { findExemptionReason } from '../builders/argos-eligibility.js'
import { applyArgosRules, buildNoViolationOutput, buildOutput, validateArgosOutput } from '../builders/argos-rules.js'

const DAY_MS = 86_400_000
const REPORT_LIMIT = 10

type EvaluationType = { output: ArgosOutputType; provider: string; usage: ArgosUsageType }

// Revisor sem poder de efeito: devolve um veredito validado e grava. Quem decide o que fazer com ele é o domínio de quem chamou.
@Injectable()
export class ArgosService {
  private readonly logger = new Logger(ArgosService.name)
  private readonly environment = createEnvironment(ArgosEnvironmentSchema)
  private consecutiveFailures = 0
  private circuitOpenUntil = 0

  constructor(
    private readonly argosReviewRepository: ArgosReviewRepositoryPort,
    private readonly outbox: OutboxService,
    @Optional() private readonly reviewProvider?: ReviewProviderPort,
  ) {}

  get mode(): ArgosModeEnum {
    return this.environment.ARGOS_MODE
  }

  get maxFollowUps(): number {
    return this.environment.ARGOS_MAX_FOLLOW_UPS
  }

  // Falha do revisor nunca atrapalha a conversa nem a entrega.
  async review(argosSubject: ArgosSubjectType): Promise<ArgosReviewType | undefined> {
    if (this.mode === ArgosModeEnum.OFF || findExemptionReason(argosSubject)) return undefined
    try {
      return await this.reviewEligible(argosSubject)
    } catch (error) {
      this.logger.error({ event: LogEventEnum.ARGOS_REVIEW_FAILED, agentRole: AgentRoleEnum.ARGOS, error })
      return undefined
    }
  }

  // Entrega só é avaliada, registrada e, fora do SHADOW, avisada ao dono. Argos não devolve trabalho ao Developer nem reabre tarefa.
  async reviewDelivery(argosSubject: ArgosSubjectType): Promise<void> {
    const argosReview = await this.review(argosSubject)
    if (!argosReview || this.mode === ArgosModeEnum.SHADOW || argosReview.goalSatisfied) return
    // Pergunta ao dono já foi enviada pela própria execução.
    if ([Verdict.WAITING_HUMAN, Verdict.BUDGET_EXCEEDED, Verdict.POLICY_RESTRICTED].includes(argosReview.verdict)) return
    try {
      await this.outbox.enqueue({
        target: 'owner',
        operation: 'message',
        idempotencyKey: 'argos:' + argosReview.dedupeKey,
        payload: { text: buildDeliveryNotice(argosReview) },
      })
    } catch (error) {
      this.logger.error({ event: LogEventEnum.ARGOS_REVIEW_FAILED, agentRole: AgentRoleEnum.ARGOS, error })
    }
  }

  async describeRecent(since: Date): Promise<string[]> {
    const argosReviews = await this.argosReviewRepository.findManySince(since, REPORT_LIMIT)
    return argosReviews.map((argosReview) => {
      const time = argosReview.createdAt.toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
      const subject = argosReview.taskCode ?? (argosReview.subjectKind === ArgosSubjectKindEnum.REPLY ? 'resposta do James' : 'entrega')
      return `${time} ${subject}: ${VERDICT_TEXT[argosReview.verdict]} (${argosReview.provider}, rodada ${argosReview.reviewRound}). ${argosReview.reasonSummary}`
    })
  }

  private async reviewEligible(argosSubject: ArgosSubjectType): Promise<ArgosReviewType> {
    const dedupeKey = buildDedupeKey(argosSubject)
    const existing = await this.argosReviewRepository.findByDedupeKey(dedupeKey)
    if (existing) return existing
    const { output, provider, usage } = await this.evaluate(argosSubject)
    const argosReview: ArgosReviewType = {
      ...redactOutput(validateArgosOutput(output)),
      id: randomUUID(),
      dedupeKey,
      subjectKind: argosSubject.kind,
      subjectId: argosSubject.subjectId,
      budgetKey: argosSubject.budgetKey,
      taskCode: argosSubject.facts.taskCode,
      mode: this.mode,
      provider,
      reviewRound: argosSubject.round,
      usage,
      createdAt: new Date(),
    }
    await this.argosReviewRepository.append(argosReview)
    this.logger.log({
      event: LogEventEnum.ARGOS_REVIEW_RECORDED,
      agentRole: AgentRoleEnum.ARGOS,
      verdict: argosReview.verdict,
      action: argosReview.recommendedAction,
      provider,
      round: argosReview.reviewRound,
    })
    return argosReview
  }

  private async evaluate(argosSubject: ArgosSubjectType): Promise<EvaluationType> {
    const deterministic = (output: ArgosOutputType): EvaluationType => ({
      output,
      provider: ArgosProviderEnum.DETERMINISTIC,
      usage: { durationMs: 0, costUsd: 0, tokens: 0 },
    })
    if (argosSubject.round > this.maxFollowUps + 1) return deterministic(buildStop(Verdict.NO_PROGRESS, 'Limite de rodadas desta pendência atingido.'))
    const ruleOutput = applyArgosRules(argosSubject)
    if (ruleOutput) return deterministic(ruleOutput)
    if (!this.reviewProvider?.capabilities.evaluatesContent) return deterministic(buildNoViolationOutput())
    // Conteúdo profissional não sai do escopo da conta de trabalho: para ele valem só as regras.
    if (argosSubject.professional) return deterministic(buildNoViolationOutput('Projeto profissional não vai a modelo de revisão.'))
    const exceeded = await this.findExceededBudget(argosSubject)
    if (exceeded) return deterministic(buildStop(Verdict.BUDGET_EXCEEDED, exceeded))
    if (Date.now() < this.circuitOpenUntil) return deterministic(buildNoViolationOutput('Provedor de revisão pausado por falhas seguidas.'))
    return this.evaluateWithProvider(this.reviewProvider, argosSubject, deterministic)
  }

  private async findExceededBudget({ budgetKey }: ArgosSubjectType): Promise<string | undefined> {
    const [byDemand, byDay] = await Promise.all([
      this.argosReviewRepository.findSpend(new Date(0), budgetKey),
      this.argosReviewRepository.findSpend(new Date(Date.now() - DAY_MS)),
    ])
    if (byDemand.reviews >= this.environment.ARGOS_MAX_REVIEWS_PER_DEMAND) return 'Limite de revisões desta demanda atingido.'
    if (byDemand.knownCostUsd >= this.environment.ARGOS_MAX_COST_PER_DEMAND_USD) return 'Limite de custo de revisão desta demanda atingido.'
    if (byDay.reviews >= this.environment.ARGOS_MAX_REVIEWS_PER_DAY) return 'Limite diário de revisões atingido.'
    if (byDay.knownCostUsd >= this.environment.ARGOS_MAX_COST_PER_DAY_USD) return 'Limite diário de custo de revisão atingido.'
    return undefined
  }

  private async evaluateWithProvider(
    reviewProvider: ReviewProviderPort,
    argosSubject: ArgosSubjectType,
    deterministic: (output: ArgosOutputType) => EvaluationType,
  ): Promise<EvaluationType> {
    const startedAt = Date.now()
    try {
      const { output, usage } = await this.runWithTimeout(reviewProvider, this.limitInput(argosSubject))
      this.consecutiveFailures = 0
      return { output, usage, provider: reviewProvider.name }
    } catch (error) {
      this.registerFailure(error)
      // A chamada pode ter gastado antes de falhar: o custo fica desconhecido, e a revisão conta no limite de quantidade.
      return {
        ...deterministic(buildNoViolationOutput('O provedor de revisão falhou.')),
        provider: reviewProvider.name,
        usage: { durationMs: Date.now() - startedAt },
      }
    }
  }

  private async runWithTimeout(reviewProvider: ReviewProviderPort, argosSubject: ArgosSubjectType) {
    const abortController = new AbortController()
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        abortController.abort()
        reject(new Error('argos review timeout'))
      }, this.environment.ARGOS_TIMEOUT_MS)
    })
    try {
      return await Promise.race([reviewProvider.evaluate(argosSubject, abortController), timeout])
    } finally {
      clearTimeout(timer)
    }
  }

  private registerFailure(error: unknown): void {
    this.consecutiveFailures += 1
    this.logger.warn({ event: LogEventEnum.ARGOS_REVIEW_FAILED, agentRole: AgentRoleEnum.ARGOS, consecutiveFailures: this.consecutiveFailures, error })
    if (this.consecutiveFailures < this.environment.ARGOS_CIRCUIT_FAILURES) return
    this.circuitOpenUntil = Date.now() + this.environment.ARGOS_CIRCUIT_COOLDOWN_MS
    this.consecutiveFailures = 0
  }

  // A evidência tem prioridade: metade do limite é dela, e o corte fica explícito para o revisor.
  private limitInput(argosSubject: ArgosSubjectType): ArgosSubjectType {
    const quarter = Math.floor(this.environment.ARGOS_MAX_INPUT_CHARS / 4)
    return {
      ...argosSubject,
      goal: cutText(redactSecretText(argosSubject.goal), quarter),
      answer: cutText(redactSecretText(argosSubject.answer), quarter),
      evidence: cutText(redactSecretText(argosSubject.evidence), quarter * 2),
    }
  }
}

const VERDICT_TEXT: Record<Verdict, string> = {
  [Verdict.SATISFIED]: 'ok',
  [Verdict.PARTIALLY_SATISFIED]: 'atende em parte',
  [Verdict.INSUFFICIENT_EVIDENCE]: 'falta evidência',
  [Verdict.CONTRADICTORY]: 'contradiz o registro oficial',
  [Verdict.NEEDS_INVESTIGATION]: 'precisa investigar mais',
  [Verdict.NEEDS_REWORK]: 'precisa de retrabalho',
  [Verdict.BLOCKED]: 'bloqueada',
  [Verdict.WAITING_HUMAN]: 'depende de você',
  [Verdict.POLICY_RESTRICTED]: 'revisão descartada por regra',
  [Verdict.BUDGET_EXCEEDED]: 'limite de revisão atingido',
  [Verdict.NO_PROGRESS]: 'sem novidade entre as rodadas',
}

function buildDeliveryNotice(argosReview: ArgosReviewType): string {
  const pendencies = [...argosReview.contradictions, ...argosReview.missingEvidence].map((pendency) => '• ' + pendency)
  return [
    `Argos (revisor automático) · ${argosReview.taskCode ?? 'entrega'}: ${VERDICT_TEXT[argosReview.verdict]}.`,
    argosReview.reasonSummary,
    ...pendencies,
    'É só um aviso: não aprovei nem mudei nada.',
  ].join('\n')
}

function buildStop(verdict: Verdict, reasonSummary: string): ArgosOutputType {
  return buildOutput({ verdict, recommendedAction: Action.STOP_REVIEW, reasonSummary })
}

function buildDedupeKey({ kind, subjectId, round, answer }: ArgosSubjectType): string {
  return createHash('sha256').update([kind, subjectId, round, answer].join('\u0000')).digest('hex')
}

function cutText(text: string, limit: number): string {
  return text.length <= limit ? text : text.slice(0, limit) + `\n(cortado: ${text.length - limit} caracteres a mais)`
}

function redactOutput(output: ArgosOutputType): ArgosOutputType {
  return {
    ...output,
    confirmedFacts: output.confirmedFacts.map(redactSecretText),
    missingEvidence: output.missingEvidence.map(redactSecretText),
    contradictions: output.contradictions.map(redactSecretText),
    followUpMessage: output.followUpMessage && redactSecretText(output.followUpMessage),
    reasonSummary: redactSecretText(output.reasonSummary),
  }
}

import { Injectable, Logger } from '@nestjs/common'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { DebateOpinionAgent, DebatePerspectiveEnum, DebateSynthesisAgent } from '../../../agents/index.js'
import type { DebateBriefType, DebateOpinionRecordType, DebateSynthesisOutputType } from '../../../agents/index.js'
import { TechnicalDebateEnvironmentSchema } from '../../infrastructure/technical-debate-environment.schema.js'

// Em sequência, não em paralelo: os participantes não disputam o mesmo workspace nem a mesma cota (RM-027).
const DEBATE_PERSPECTIVES = [DebatePerspectiveEnum.ARCHITECTURE, DebatePerspectiveEnum.IMPLEMENTATION, DebatePerspectiveEnum.RISK] as const
const MIN_OPINIONS_FOR_SYNTHESIS = 2

export type TechnicalDebateResultType = {
  synthesis?: DebateSynthesisOutputType
  missingPerspectives: DebatePerspectiveEnum[]
  costUsd: number
  calls: number
}

type DebateBudgetType = { startedAt: number; costUsd: number; calls: number }

class DebateTimeoutError extends Error {}

@Injectable()
export class TechnicalDebateService {
  private readonly logger = new Logger(TechnicalDebateService.name)
  private readonly environment = createEnvironment(TechnicalDebateEnvironmentSchema)

  constructor(
    private readonly debateOpinionAgent: DebateOpinionAgent,
    private readonly debateSynthesisAgent: DebateSynthesisAgent,
  ) {}

  isEnabled(): boolean {
    return this.environment.AGENT_DEBATE_ENABLED
  }

  async debate(debateBrief: DebateBriefType): Promise<TechnicalDebateResultType> {
    const debateBudget: DebateBudgetType = { startedAt: Date.now(), costUsd: 0, calls: 0 }
    const opinions = await this.collectOpinions(debateBrief, debateBudget)
    const missingPerspectives = DEBATE_PERSPECTIVES.filter((perspective) => !opinions.some((opinion) => opinion.perspective === perspective))
    const synthesis = await this.synthesizeWhenPossible(debateBrief, opinions, missingPerspectives, debateBudget)
    this.logFinished(debateBudget, missingPerspectives, Boolean(synthesis))
    return { synthesis, missingPerspectives, costUsd: debateBudget.costUsd, calls: debateBudget.calls }
  }

  private async collectOpinions(debateBrief: DebateBriefType, debateBudget: DebateBudgetType): Promise<DebateOpinionRecordType[]> {
    const opinions: DebateOpinionRecordType[] = []
    for (const perspective of DEBATE_PERSPECTIVES) {
      if (!this.hasBudgetLeft(debateBudget)) break
      const opinion = await this.runWithinBudget(perspective, debateBudget, () => this.debateOpinionAgent.execute({ perspective, brief: debateBrief }))
      if (opinion) opinions.push({ perspective, opinion })
    }
    return opinions
  }

  private async synthesizeWhenPossible(
    debateBrief: DebateBriefType,
    opinions: DebateOpinionRecordType[],
    missingPerspectives: DebatePerspectiveEnum[],
    debateBudget: DebateBudgetType,
  ): Promise<DebateSynthesisOutputType | undefined> {
    if (opinions.length < MIN_OPINIONS_FOR_SYNTHESIS || !this.hasBudgetLeft(debateBudget)) return undefined
    return this.runWithinBudget('synthesis', debateBudget, () => this.debateSynthesisAgent.execute({ brief: debateBrief, opinions, missingPerspectives }))
  }

  private hasBudgetLeft(debateBudget: DebateBudgetType): boolean {
    return debateBudget.costUsd < this.environment.AGENT_DEBATE_MAX_COST_USD && Date.now() - debateBudget.startedAt < this.environment.AGENT_DEBATE_TIMEOUT_MS
  }

  // Participante que falha ou estoura o tempo restante fica de fora e a análise sai parcial; o debate não derruba a conversa.
  // O tempo só para a espera: a chamada em andamento termina sozinha, presa ao teto por execução (AGENT_MAX_BUDGET_USD).
  private async runWithinBudget<Output>(
    participant: string,
    debateBudget: DebateBudgetType,
    run: () => Promise<{ output: Output; costUsd?: number }>,
  ): Promise<Output | undefined> {
    debateBudget.calls += 1
    try {
      const agentExecutionResult = await this.withRemainingTime(run(), debateBudget)
      debateBudget.costUsd += agentExecutionResult.costUsd ?? 0
      return agentExecutionResult.output
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.DEBATE_PARTICIPANT_FAILED, participant, timeout: error instanceof DebateTimeoutError, error })
      return undefined
    }
  }

  private async withRemainingTime<Result>(pending: Promise<Result>, debateBudget: DebateBudgetType): Promise<Result> {
    const remainingMs = this.environment.AGENT_DEBATE_TIMEOUT_MS - (Date.now() - debateBudget.startedAt)
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new DebateTimeoutError('debate timeout')), Math.max(remainingMs, 0))
    })
    try {
      return await Promise.race([pending, timeout])
    } finally {
      clearTimeout(timer)
    }
  }

  private logFinished(debateBudget: DebateBudgetType, missingPerspectives: DebatePerspectiveEnum[], synthesized: boolean): void {
    this.logger.log({
      event: LogEventEnum.DEBATE_FINISHED,
      calls: debateBudget.calls,
      costUsd: Number(debateBudget.costUsd.toFixed(4)),
      durationMs: Date.now() - debateBudget.startedAt,
      missing: missingPerspectives.join(',') || undefined,
      synthesized,
    })
  }
}

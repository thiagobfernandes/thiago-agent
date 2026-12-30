import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { Injectable, Logger, Optional } from '@nestjs/common'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { AdvisorDecisionEnum, ArgosAdvisorAgent, type ArgosAdvisorInputType, type ArgosAdvisorOutputType } from '../../../agents/index.js'
import { ArgosAdviceMemoryRepositoryPort } from '../../domain/ports/argos-advice-memory.repository.port.js'
import { ArgosEnvironmentSchema } from '../../infrastructure/argos-environment.schema.js'
import { findRuleHints, hashQuestion, isOwnerMatter, resolveScriptQuestion } from '../builders/argos-advice.resolver.js'

const ADVICE_TIMEOUT_MS = 5 * 60_000
const DAY_MS = 24 * 60 * 60_000

export type AdvisorResolutionType = { question: string; answer: string; evidence: string[] }
export type AdviceType = { resolved: AdvisorResolutionType[]; pending: string[]; costUsd: number }
export type AdviceRequestType = ArgosAdvisorInputType & { taskId: string; workspacePath: string }
type AdvisorAnswerType = ArgosAdvisorOutputType['answers'][number]
type DeterministicAdviceType = { resolved: AdvisorResolutionType[]; pending: string[]; remaining: string[] }

// Responde a dúvida técnica no lugar do dono. Primeiro sem modelo (ARGOS_ADVISOR_DETERMINISTIC); o modelo só sugere o que
// sobrar, e aqui se confere assunto, evidência e confiança.
@Injectable()
export class ArgosAdvisorService {
  private readonly logger = new Logger(ArgosAdvisorService.name)
  private readonly environment = createEnvironment(ArgosEnvironmentSchema)

  constructor(
    private readonly argosAdvisorAgent: ArgosAdvisorAgent,
    @Optional() private readonly argosAdviceMemoryRepository?: ArgosAdviceMemoryRepositoryPort,
  ) {}

  // Desligado ou com falha sem nada resolvido: undefined, e a pergunta segue para o dono como antes.
  async advise({ taskId, workspacePath, ...advisorInput }: AdviceRequestType): Promise<AdviceType | undefined> {
    if (!this.environment.ARGOS_ADVISOR_ENABLED) return undefined
    const deterministicAdvice = await this.resolveWithoutModel(advisorInput.questions, workspacePath)
    if (!deterministicAdvice.remaining.length) return this.logAdvice(advisorInput.askedBy, { ...deterministicAdvice, costUsd: 0 })
    const modelAdvice = await this.adviseWithModel({ ...advisorInput, questions: deterministicAdvice.remaining }, taskId, workspacePath)
    if (!modelAdvice) return deterministicAdvice.resolved.length ? this.buildFallback(deterministicAdvice, advisorInput.askedBy) : undefined
    await this.rememberSafely(modelAdvice.resolved)
    return this.logAdvice(advisorInput.askedBy, {
      resolved: [...deterministicAdvice.resolved, ...modelAdvice.resolved],
      pending: [...deterministicAdvice.pending, ...modelAdvice.pending],
      costUsd: modelAdvice.costUsd,
    })
  }

  private async resolveWithoutModel(questions: string[], workspacePath: string): Promise<DeterministicAdviceType> {
    const deterministicAdvice: DeterministicAdviceType = { resolved: [], pending: [], remaining: [] }
    if (!this.environment.ARGOS_ADVISOR_DETERMINISTIC) return { ...deterministicAdvice, remaining: questions }
    for (const question of questions) {
      if (isOwnerMatter(question)) {
        deterministicAdvice.pending.push(question)
        continue
      }
      const known = (await this.findRememberedSafely(question, workspacePath)) ?? resolveScriptQuestion(question, workspacePath)
      if (known) deterministicAdvice.resolved.push({ question, ...known })
      else deterministicAdvice.remaining.push(question)
    }
    return deterministicAdvice
  }

  // Só a resposta do mesmo projeto, recente e com a evidência ainda no lugar: o código pode ter mudado desde então.
  private async findRememberedSafely(question: string, workspacePath: string): Promise<Omit<AdvisorResolutionType, 'question'> | undefined> {
    const projectId = CorrelationContext.get().projectId
    if (!projectId || !this.argosAdviceMemoryRepository) return undefined
    try {
      const since = new Date(Date.now() - this.environment.ARGOS_ADVISOR_MEMORY_DAYS * DAY_MS)
      const remembered = await this.argosAdviceMemoryRepository.findLatest(projectId, hashQuestion(question), since)
      if (!remembered || !hasReadableEvidence(remembered.evidence, [workspacePath])) return undefined
      return { answer: remembered.answer, evidence: remembered.evidence }
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.ARGOS_ADVICE_FAILED, agentRole: AgentRoleEnum.ARGOS, error })
      return undefined
    }
  }

  private async adviseWithModel(advisorInput: ArgosAdvisorInputType, taskId: string, workspacePath: string): Promise<AdviceType | undefined> {
    const abortController = new AbortController()
    const timer = setTimeout(() => abortController.abort(), ADVICE_TIMEOUT_MS)
    const hints = this.environment.ARGOS_ADVISOR_DETERMINISTIC ? findRuleHints(advisorInput.questions, workspacePath) : undefined
    try {
      const { output, costUsd } = await this.argosAdvisorAgent.execute({ ...advisorInput, hints }, { taskId, workspacePath, abortController })
      return { ...buildAdvice(advisorInput.questions, output, [workspacePath, ...advisorInput.readablePaths]), costUsd }
    } catch (error) {
      this.logger.error({ event: LogEventEnum.ARGOS_ADVICE_FAILED, agentRole: AgentRoleEnum.ARGOS, error })
      return undefined
    } finally {
      clearTimeout(timer)
    }
  }

  private buildFallback(deterministicAdvice: DeterministicAdviceType, askedBy: string): AdviceType {
    return this.logAdvice(askedBy, {
      resolved: deterministicAdvice.resolved,
      pending: [...deterministicAdvice.pending, ...deterministicAdvice.remaining],
      costUsd: 0,
    })
  }

  private async rememberSafely(resolutions: AdvisorResolutionType[]): Promise<void> {
    const projectId = CorrelationContext.get().projectId
    if (!projectId || !this.argosAdviceMemoryRepository || !this.environment.ARGOS_ADVISOR_DETERMINISTIC) return
    try {
      for (const { question, answer, evidence } of resolutions) {
        await this.argosAdviceMemoryRepository.append({
          id: randomUUID(),
          projectId,
          questionHash: hashQuestion(question),
          question,
          answer,
          evidence,
          source: 'model',
          createdAt: new Date(),
        })
      }
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.ARGOS_ADVICE_FAILED, agentRole: AgentRoleEnum.ARGOS, error })
    }
  }

  private logAdvice(askedBy: string, advice: AdviceType): AdviceType {
    this.logger.log({
      event: LogEventEnum.ARGOS_ADVICE_GIVEN,
      agentRole: AgentRoleEnum.ARGOS,
      askedBy,
      resolved: advice.resolved.length,
      pending: advice.pending.length,
    })
    return advice
  }
}

function buildAdvice(questions: string[], { answers }: ArgosAdvisorOutputType, readableRoots: string[]): Omit<AdviceType, 'costUsd'> {
  const resolved: AdvisorResolutionType[] = []
  const pending: string[] = []
  for (const [index, question] of questions.entries()) {
    const advisorAnswer = answers.find((answer) => answer.questionNumber === index + 1)
    const answer = redactSecretText(advisorAnswer?.answer.trim() ?? '')
    const grounded = Boolean(advisorAnswer && answer && advisorAnswer.confidence !== 'low' && hasReadableEvidence(advisorAnswer.evidence, readableRoots))
    if (advisorAnswer?.decision === AdvisorDecisionEnum.ANSWERED && grounded && !isOwnerMatter(question))
      resolved.push({ question, answer, evidence: advisorAnswer.evidence })
    else pending.push(buildPendingQuestion(question, grounded ? answer : '', advisorAnswer))
  }
  return { resolved, pending }
}

function buildPendingQuestion(question: string, finding: string, advisorAnswer: AdvisorAnswerType | undefined): string {
  if (!finding) return question
  const remaining = advisorAnswer?.decision === AdvisorDecisionEnum.PARTIAL && !isOwnerMatter(question) ? advisorAnswer.remaining?.trim() : undefined
  return `${remaining || question}\n(O Argos apurou: ${finding})`
}

// Pelo menos um arquivo citado existe e está nas pastas liberadas.
function hasReadableEvidence(evidence: string[], readableRoots: string[]): boolean {
  return evidence.some((reference) => {
    const file = path.resolve(readableRoots[0], reference.trim().replace(/:[\d,\s-]+$/, ''))
    return readableRoots.some((root) => file.startsWith(path.resolve(root) + path.sep)) && existsSync(file)
  })
}

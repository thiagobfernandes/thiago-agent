import { existsSync } from 'node:fs'
import path from 'node:path'
import { Injectable, Logger } from '@nestjs/common'
import { requiresSpecificApproval } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { AdvisorDecisionEnum, ArgosAdvisorAgent, type ArgosAdvisorInputType, type ArgosAdvisorOutputType } from '../../../agents/index.js'
import { ArgosEnvironmentSchema } from '../../infrastructure/argos-environment.schema.js'

const ADVICE_TIMEOUT_MS = 5 * 60_000
// Assunto que é do dono mesmo que o modelo diga o contrário. Errar para mais só faz a pergunta chegar a ele.
const OWNER_MATTER =
  /\b(?:autoriz\w*|aprov\w*|permiss\w*|credencia\w*|senhas?|chaves? de api|api keys?|instal\w*|custos?|gastos?|gastar|orcamento|prazos?|prioridade|licencas?|contrat\w*)\b/

export type AdvisorResolutionType = { question: string; answer: string; evidence: string[] }
export type AdviceType = { resolved: AdvisorResolutionType[]; pending: string[]; costUsd: number }
export type AdviceRequestType = ArgosAdvisorInputType & { taskId: string; workspacePath: string }
type AdvisorAnswerType = ArgosAdvisorOutputType['answers'][number]

// Responde a dúvida técnica no lugar do dono. O modelo sugere; aqui se confere assunto, evidência e confiança.
@Injectable()
export class ArgosAdvisorService {
  private readonly logger = new Logger(ArgosAdvisorService.name)
  private readonly environment = createEnvironment(ArgosEnvironmentSchema)

  constructor(private readonly argosAdvisorAgent: ArgosAdvisorAgent) {}

  // Desligado ou com falha: undefined, e a pergunta segue para o dono como antes.
  async advise({ taskId, workspacePath, ...advisorInput }: AdviceRequestType): Promise<AdviceType | undefined> {
    if (!this.environment.ARGOS_ADVISOR_ENABLED) return undefined
    const abortController = new AbortController()
    const timer = setTimeout(() => abortController.abort(), ADVICE_TIMEOUT_MS)
    try {
      const { output, costUsd } = await this.argosAdvisorAgent.execute(advisorInput, { taskId, workspacePath, abortController })
      const advice = buildAdvice(advisorInput.questions, output, [workspacePath, ...advisorInput.readablePaths])
      this.logger.log({
        event: LogEventEnum.ARGOS_ADVICE_GIVEN,
        agentRole: AgentRoleEnum.ARGOS,
        askedBy: advisorInput.askedBy,
        resolved: advice.resolved.length,
        pending: advice.pending.length,
      })
      return { ...advice, costUsd }
    } catch (error) {
      this.logger.error({ event: LogEventEnum.ARGOS_ADVICE_FAILED, agentRole: AgentRoleEnum.ARGOS, error })
      return undefined
    } finally {
      clearTimeout(timer)
    }
  }
}

function buildAdvice(questions: string[], { answers }: ArgosAdvisorOutputType, readableRoots: string[]): Omit<AdviceType, 'costUsd'> {
  const resolved: AdvisorResolutionType[] = []
  const pending: string[] = []
  for (const [index, question] of questions.entries()) {
    const advisorAnswer = answers.find((answer) => answer.questionNumber === index + 1)
    const answer = redactSecretText(advisorAnswer?.answer.trim() ?? '')
    const grounded = Boolean(advisorAnswer && answer && advisorAnswer.confidence !== 'low' && hasReadableEvidence(advisorAnswer, readableRoots))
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

function isOwnerMatter(question: string): boolean {
  const normalized = question
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
  return OWNER_MATTER.test(normalized) || requiresSpecificApproval(question)
}

// Pelo menos um arquivo citado existe e está nas pastas liberadas.
function hasReadableEvidence({ evidence }: AdvisorAnswerType, readableRoots: string[]): boolean {
  return evidence.some((reference) => {
    const file = path.resolve(readableRoots[0], reference.trim().replace(/:[\d,\s-]+$/, ''))
    return readableRoots.some((root) => file.startsWith(path.resolve(root) + path.sep)) && existsSync(file)
  })
}

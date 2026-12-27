import { Injectable } from '@nestjs/common'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import type { ProjectEntity } from '../../domain/entities/project.entity.js'
import type { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { HumanDecisionStatusEnum } from '../../domain/enums/human-decision-status.enum.js'
import { ProjectTaskStatusEnum } from '../../domain/enums/project-task-status.enum.js'
import { HumanDecisionRepositoryPort } from '../../domain/ports/human-decision.repository.port.js'
import { ProjectTaskRepositoryPort } from '../../domain/ports/project-task.repository.port.js'
import type { HumanDecisionType } from '../../domain/types/human-decision.type.js'
import { HumanAnswerKindEnum, classifyHumanAnswer, extractDecisionOptions, isQuoteOf } from './human-decision.interpreter.js'

const TASK_CODE = /\b[A-Z][A-Z0-9]{1,5}-\d{3,}\b/gi
const BRACKETED_CODE = /\[([A-Z][A-Z0-9]{1,5}-\d{3,})\]/i
const QUESTION_PREVIEW_LIMIT = 120

export type PendingDecisionType = { humanDecision: HumanDecisionType; task: ProjectTaskEntity }

export type HumanAnswerMessageType = {
  text: string
  // Texto da mensagem que o dono respondeu citando.
  quotedText?: string
  // Última coisa que o assistente disse: resposta curta sem código só vale para a pergunta que está na tela.
  lastAssistantText?: string
  approvalRequestOpen: boolean
}

export type HumanAnswerTargetType = { kind: 'answer'; code: string; text: string } | { kind: 'ask'; reply: string }

// Perguntas ao dono: registro na mesma transação do bloqueio e escolha determinística de qual pergunta uma resposta responde.
@Injectable()
export class HumanDecisionService {
  constructor(
    private readonly humanDecisionRepository: HumanDecisionRepositoryPort,
    private readonly projectTaskRepository: ProjectTaskRepositoryPort,
  ) {}

  async open(project: ProjectEntity, task: ProjectTaskEntity, executionTaskId: string, question: string, requesterId?: string): Promise<void> {
    await this.humanDecisionRepository.supersedePending(task.id)
    const safeQuestion = redactSecretText(question)
    await this.humanDecisionRepository.append({
      projectId: project.id,
      projectTaskId: task.id,
      executionTaskId,
      account: project.account,
      requesterId,
      question: safeQuestion,
      options: extractDecisionOptions(safeQuestion),
    })
  }

  async findManyByTask(projectTaskId: string): Promise<HumanDecisionType[]> {
    return this.humanDecisionRepository.findManyByTask(projectTaskId)
  }

  async findPendingByTask(projectTaskId: string): Promise<HumanDecisionType | undefined> {
    return (await this.findManyByTask(projectTaskId)).findLast((humanDecision) => humanDecision.status === HumanDecisionStatusEnum.PENDING)
  }

  // Só conta como pendente a pergunta de uma tarefa que continua parada na mesma execução.
  async findPending(): Promise<PendingDecisionType[]> {
    const pendingDecisions = await Promise.all(
      (await this.humanDecisionRepository.findPending()).map(async (humanDecision) => ({
        humanDecision,
        task: await this.projectTaskRepository.findOneById(humanDecision.projectTaskId).catch(() => undefined),
      })),
    )
    return pendingDecisions.filter(
      (pending): pending is PendingDecisionType =>
        pending.task?.status === ProjectTaskStatusEnum.BLOCKED && pending.task.executionTaskIds.at(-1) === pending.humanDecision.executionTaskId,
    )
  }

  // Bloqueio anterior ao registro de perguntas, ou parada que não foi pergunta (falha, revisão esgotada).
  async findBlockedWithoutDecision(): Promise<ProjectTaskEntity[]> {
    const [blockedTasks] = await this.projectTaskRepository.findMany({ filter: { status: ProjectTaskStatusEnum.BLOCKED }, unPaginated: true })
    return blockedTasks
  }

  async claimAnswer(humanDecision: HumanDecisionType, response: string, answeredBy: string, responseMessageId?: string): Promise<boolean> {
    return this.humanDecisionRepository.claimAnswer(humanDecision.id, { response, answeredBy, responseMessageId })
  }

  // Resposta a um bloqueio anterior ao registro de perguntas: entra no histórico já respondida, para a execução nova recebê-la inteira.
  async recordAnswered(
    project: ProjectEntity,
    task: ProjectTaskEntity,
    executionTaskId: string,
    { question, response, answeredBy, responseMessageId }: { question: string; response: string; answeredBy: string; responseMessageId?: string },
  ): Promise<HumanDecisionType> {
    const humanDecision = await this.humanDecisionRepository.append({
      projectId: project.id,
      projectTaskId: task.id,
      executionTaskId,
      account: project.account,
      requesterId: answeredBy,
      question,
      options: [],
    })
    await this.claimAnswer(humanDecision, response, answeredBy, responseMessageId)
    return humanDecision
  }

  async linkExecution(humanDecision: HumanDecisionType, resumedExecutionTaskId: string): Promise<void> {
    await this.humanDecisionRepository.linkExecution(humanDecision.id, resumedExecutionTaskId)
  }

  async markSent(executionTaskId: string): Promise<void> {
    await this.humanDecisionRepository.markSent(executionTaskId)
  }

  async markResumed(executionTaskId: string): Promise<void> {
    await this.humanDecisionRepository.markResumed(executionTaskId)
  }

  async supersedePending(projectTaskId: string): Promise<void> {
    await this.humanDecisionRepository.supersedePending(projectTaskId)
  }

  // Ordem: mensagem citada, código no texto e, sem nenhum dos dois, a única pergunta possível. Na dúvida pergunta; nunca escolhe.
  async resolveAnswerTarget(message: HumanAnswerMessageType): Promise<HumanAnswerTargetType | undefined> {
    if (message.text.trim().endsWith('?')) return undefined
    const pendingDecisions = await this.findPending()
    return (
      (await this.resolveByQuote(message, pendingDecisions)) ??
      this.resolveByCode(message.text, pendingDecisions) ??
      resolveBareAnswer(message, pendingDecisions)
    )
  }

  private async resolveByQuote(
    { text, quotedText }: HumanAnswerMessageType,
    pendingDecisions: PendingDecisionType[],
  ): Promise<HumanAnswerTargetType | undefined> {
    if (!quotedText) return undefined
    const quoted = pendingDecisions.filter(({ humanDecision }) => isQuoteOf(quotedText, humanDecision.question))
    const code = BRACKETED_CODE.exec(quotedText)?.[1].toUpperCase()
    const target = quoted.length > 1 ? quoted.find(({ task }) => task.code === code) : quoted[0]
    if (target) return { kind: 'answer', code: target.task.code, text }
    const sameTask = pendingDecisions.find(({ task }) => task.code === code)
    if (!sameTask) return undefined
    const earlier = (await this.findManyByTask(sameTask.task.id)).find((humanDecision) => isQuoteOf(quotedText, humanDecision.question))
    return earlier && { kind: 'ask', reply: buildOldQuestionReply(sameTask) }
  }

  // "Aprovo ORB-003", "ORB-003: opção B": o código diz a tarefa; o resto precisa ser uma resposta, não outro pedido.
  private resolveByCode(text: string, pendingDecisions: PendingDecisionType[]): HumanAnswerTargetType | undefined {
    const codes = [...new Set((text.match(TASK_CODE) ?? []).map((code) => code.toUpperCase()))]
    const target = codes.length === 1 ? pendingDecisions.find(({ task }) => task.code === codes[0]) : undefined
    if (!target) return undefined
    const answer = text
      .replace(TASK_CODE, ' ')
      .replace(/^[\s:,—–-]+|[\s:,—–-]+$/g, '')
      .replace(/\s+/g, ' ')
    if (!answer || classifyHumanAnswer(answer) === HumanAnswerKindEnum.INSTRUCTION) return undefined
    // "Retoma" não responde a pergunta: o fluxo de retomada mostra a pergunta de novo.
    if (classifyHumanAnswer(answer) === HumanAnswerKindEnum.CONTINUE) return undefined
    return { kind: 'answer', code: target.task.code, text: answer }
  }
}

function resolveBareAnswer(message: HumanAnswerMessageType, pendingDecisions: PendingDecisionType[]): HumanAnswerTargetType | undefined {
  const kind = classifyHumanAnswer(message.text)
  if (!pendingDecisions.length || message.text.match(TASK_CODE) || kind === HumanAnswerKindEnum.INSTRUCTION) return undefined
  const onScreen = pendingDecisions.some(({ humanDecision }) => isQuoteOf(message.lastAssistantText, humanDecision.question))
  // Com um plano esperando aprovação na tela, "sim" é do plano.
  if (kind !== HumanAnswerKindEnum.OPTION && (message.approvalRequestOpen || !onScreen)) return undefined
  const candidates =
    kind === HumanAnswerKindEnum.OPTION && !onScreen ? pendingDecisions.filter(({ humanDecision }) => humanDecision.options.length) : pendingDecisions
  if (candidates.length > 1) return { kind: 'ask', reply: buildChooseDecisionReply(candidates) }
  return candidates[0] && { kind: 'answer', code: candidates[0].task.code, text: message.text.trim() }
}

export function buildChooseDecisionReply(pendingDecisions: PendingDecisionType[]): string {
  return [
    'Tem mais de uma pergunta esperando você e não quero adivinhar qual é. Me responde citando a mensagem ou com o código:',
    ...pendingDecisions.map(({ humanDecision, task }) => `• ${task.code}: ${buildQuestionPreview(humanDecision.question)}`),
  ].join('\n')
}

export function buildQuestionPreview(question: string): string {
  const singleLine = question.replace(/\s+/g, ' ').trim()
  return singleLine.length <= QUESTION_PREVIEW_LIMIT ? singleLine : singleLine.slice(0, QUESTION_PREVIEW_LIMIT - 1) + '…'
}

function buildOldQuestionReply({ humanDecision, task }: PendingDecisionType): string {
  return `Você citou uma pergunta antiga da ${task.code}. A que está valendo agora é:\n${humanDecision.question}\n\nNada foi aplicado; me responde essa.`
}

// O que o dono já decidiu nesta tarefa, inteiro e na ordem: é o que a execução nova precisa para não perguntar de novo.
export function buildDecisionHistory(humanDecisions: HumanDecisionType[]): string {
  const answered = humanDecisions.filter((humanDecision) => humanDecision.response)
  if (!answered.length) return ''
  return [
    'A execução anterior desta tarefa parou com pergunta ao proprietário. Decisões dele, em ordem (a mais recente vale mais):',
    ...answered.map((humanDecision) => `Pergunta: ${humanDecision.question}\nResposta do proprietário: ${humanDecision.response}`),
    'Siga com essas respostas. Se ele delegou a decisão, decida você pelo caminho mais seguro e registre a escolha no resumo; não repita a pergunta. O que já foi feito está no workspace.',
  ].join('\n')
}

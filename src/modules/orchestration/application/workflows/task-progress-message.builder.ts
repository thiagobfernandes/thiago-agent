import type { WorkflowStepType } from '../../../../shared/agent-kit/application/workflow/base.workflow.js'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { shortenText } from '../../../../shared/application/text.shortener.js'
import { findAgentLogBadge } from '../../../../shared/observability/logger/agent-log-badge.js'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import type { MachineNoticeType } from '../../../machine/index.js'
import { TaskExecutionNodeEnum as Node } from './task-execution.workflow.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

const SUMMARY_LIMIT = 180
const MAX_LISTED_COMMANDS = 3
const COMMAND_LIMIT = 100

type StateUpdateType = Partial<TaskExecutionStateType>

const DEVELOPER_TRACK_TEXTS: Partial<Record<ExecutionTrackEnum, string>> = {
  [ExecutionTrackEnum.RESEARCH]: 'pesquisando',
  [ExecutionTrackEnum.VALIDATION]: 'testando de verdade',
  [ExecutionTrackEnum.TEXT_DELIVERY]: 'preparando o envio',
  [ExecutionTrackEnum.VISUAL_ASSET]: 'gerando a imagem',
}

const START_BUILDERS: Record<Node, (state: TaskExecutionStateType) => string> = {
  [Node.SUPERVISOR]: (state) => (state.pendingHandoffId ? 'respondendo a dúvida do Developer' : 'lendo o projeto e montando os passos'),
  [Node.DEVELOPER]: buildDeveloperStart,
  [Node.REVIEWER]: (state) => (state.reviewRounds ? `conferindo de novo (rodada ${state.reviewRounds + 1})` : 'conferindo as mudanças'),
  [Node.DOCUMENTATION]: () => 'atualizando a documentação',
  [Node.FINALIZER]: () => 'escrevendo o resumo pra você',
  [Node.LEARNING_PATH_ARCHITECT]: () => 'montando e registrando o plano de estudos',
}

// Finalizer e Learning Path não têm aviso de fim: a mensagem final chega logo depois.
const FINISH_BUILDERS: Partial<Record<string, (stateUpdate: StateUpdateType) => string | undefined>> = {
  [Node.SUPERVISOR]: buildSupervisorFinish,
  [Node.DEVELOPER]: buildDeveloperFinish,
  [Node.REVIEWER]: buildReviewerFinish,
  [Node.DOCUMENTATION]: buildDocumentationFinish,
}

export function buildStepStartedText(nodeName: Node, state: TaskExecutionStateType): string {
  return `▶️ ${describeAgentName(nodeName)} começou: ${START_BUILDERS[nodeName](state)}.`
}

// Parada com pergunta fica em silêncio aqui: a própria pergunta é a próxima mensagem.
export function buildStepFinishedText({ nodeName, stateUpdate }: WorkflowStepType<TaskExecutionStateType>): string | undefined {
  if (stateUpdate.executionPlan?.blockingQuestions.length) return undefined
  const outcome = FINISH_BUILDERS[nodeName]?.(stateUpdate)
  return outcome && `✅ ${describeAgentName(nodeName)} terminou: ${outcome}`
}

export function buildMachineNoticeText({ requestedBy, commands, success }: MachineNoticeType): string {
  const agentName = describeAgentName(AgentRoleEnum.MACHINE_OPERATOR)
  if (success === undefined) return [`▶️ ${agentName} começou, a pedido do ${requestedBy}:`, ...buildCommandLines(commands)].join('\n')
  return success
    ? `✅ ${agentName} terminou e devolveu pro ${requestedBy}.`
    : `⚠️ ${agentName} não conseguiu terminar. O ${requestedBy} recebeu o erro e segue daí.`
}

// O dono sempre vê o que foi respondido no lugar dele, para poder discordar.
export function buildAdvisorText({ advisorAnswers }: StateUpdateType): string | undefined {
  if (!advisorAnswers?.length) return undefined
  const answerLines = advisorAnswers.map(({ question, answer }) => `*Dúvida:* ${question}\n*Resposta:* ${answer}`)
  return ['👁️ *O Argos respondeu uma dúvida técnica por você*', ...answerLines, 'Se discordar, me manda a correção com o código da tarefa.'].join('\n\n')
}

// Mesmos nomes e emojis do log, com a caixa normal do WhatsApp.
function describeAgentName(role: string): string {
  const [emoji, ...words] = (findAgentLogBadge(role)?.label ?? role).split(' ')
  const name = words
    .join(' ')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/(^|\s)\S/g, (initial) => initial.toUpperCase())
  return `${emoji} *${name}*`
}

function buildDeveloperStart(state: TaskExecutionStateType): string {
  const issuesCount = state.reviewVerdict?.approved === false ? state.reviewVerdict.issues.length : 0
  if (issuesCount) return `corrigindo ${pluralize(issuesCount, 'ponto', 'pontos')} da revisão`
  const track = state.executionPlan?.track
  const trackText = track && DEVELOPER_TRACK_TEXTS[track]
  if (trackText) return trackText
  return state.questionRounds
    ? 'continuando com a resposta do Supervisor'
    : `implementando ${pluralize(state.executionPlan?.steps.length ?? 0, 'passo', 'passos')}`
}

function buildSupervisorFinish({ executionPlan, questionRounds }: StateUpdateType): string | undefined {
  if (!executionPlan) return undefined
  if (questionRounds) return 'dúvida respondida.'
  return `${pluralize(executionPlan.steps.length, 'passo', 'passos')}. ${shortenText(executionPlan.summary, SUMMARY_LIMIT)}`
}

function buildDeveloperFinish({ developerReport }: StateUpdateType): string | undefined {
  if (!developerReport) return undefined
  if (developerReport.technicalQuestion) return 'ficou com uma dúvida técnica e passou pro Supervisor.'
  const changedFilesCount = developerReport.changedFiles.length
  return changedFilesCount ? `${pluralize(changedFilesCount, 'arquivo alterado', 'arquivos alterados')}.` : 'sem alterar arquivos.'
}

function buildReviewerFinish({ reviewVerdict }: StateUpdateType): string | undefined {
  if (!reviewVerdict) return undefined
  return reviewVerdict.approved ? 'aprovado.' : `${pluralize(reviewVerdict.issues.length, 'ponto', 'pontos')} para ajustar.`
}

function buildDocumentationFinish({ documentationReport }: StateUpdateType): string | undefined {
  if (!documentationReport) return undefined
  const updatedFilesCount = documentationReport.updatedFiles.length
  return updatedFilesCount ? `${pluralize(updatedFilesCount, 'documento atualizado', 'documentos atualizados')}.` : 'nada para atualizar.'
}

function buildCommandLines(commands: string[]): string[] {
  const commandLines = commands.slice(0, MAX_LISTED_COMMANDS).map((command) => `$ ${shortenText(command, COMMAND_LIMIT)}`)
  const hiddenCount = commands.length - commandLines.length
  return hiddenCount > 0 ? [...commandLines, `_e mais ${hiddenCount}_`] : commandLines
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

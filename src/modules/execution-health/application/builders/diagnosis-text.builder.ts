import { type Operation, policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { TaskJobStateEnum } from '../../../tasks/index.js'
import { ExecutionConditionEnum as Condition } from '../../domain/enums/execution-condition.enum.js'
import type {
  AgentActivityType,
  ExecutionCostType,
  ExecutionHealthType,
  ExecutionSnapshotType,
  TimelineEntryType,
} from '../../domain/types/execution-health.type.js'

export const UNAVAILABLE = 'indisponível'

const CONDITION_TEXT: Record<Condition, string> = {
  [Condition.NOT_STARTED]: 'ainda não começou',
  [Condition.WAITING_APPROVAL]: 'esperando sua aprovação',
  [Condition.WAITING_HUMAN]: 'parada esperando você',
  [Condition.WAITING_CARD]: 'esperando o Trello confirmar o cartão',
  [Condition.WAITING_QUEUE]: 'na fila para rodar',
  [Condition.PAUSED]: 'em pausa, com nova tentativa agendada',
  [Condition.STARTING]: 'começando agora',
  [Condition.WORKING]: 'rodando',
  [Condition.NO_PROGRESS]: 'rodando, mas sem avanço recente',
  [Condition.ORPHAN]: 'travada: nada está rodando e não há nada na fila',
  [Condition.ANSWER_INCOMPLETE]: 'parada: sua resposta foi gravada cortada',
  [Condition.INCONSISTENT]: 'divergente: a tarefa consta em andamento, mas a execução terminou',
  [Condition.FINISHED]: 'encerrada',
}

const NEXT_CHECKS: Partial<Record<Condition, string>> = {
  [Condition.WAITING_CARD]: 'ver se o Trello respondeu; a entrega é repetida sozinha',
  [Condition.WAITING_QUEUE]: 'ver se outra tarefa está ocupando a execução (“agentes ativos”)',
  [Condition.NO_PROGRESS]: 'olhar de novo em alguns minutos; um comando longo não registra avanço enquanto roda',
  [Condition.ORPHAN]: 'o vigia recoloca na fila na próxima varredura, até o limite de tentativas',
  [Condition.INCONSISTENT]: 'conferir o resultado da execução antes de repetir',
}

// Chave de deduplicação gravada no começo de algumas atividades (<execução>:<etapa>:<n> · texto).
const ACTIVITY_KEY = /^[0-9a-f-]{36}:[\w:.-]+ · /

const TASK_STATUS_TEXT: Record<string, string> = {
  backlog: 'no backlog',
  planning: 'em planejamento',
  awaiting_approval: 'aguardando aprovação',
  todo: 'a fazer',
  in_development: 'em desenvolvimento',
  in_review: 'em revisão',
  documentation: 'em documentação',
  blocked: 'bloqueada',
  done: 'concluída',
  canceled: 'cancelada',
}

const EXECUTION_STATUS_TEXT: Record<string, string> = {
  QUEUED: 'criada, ainda não começou',
  RUNNING: 'iniciada e não encerrada',
  COMPLETED: 'encerrada',
  FAILED: 'falhou',
}

const READ_ONLY_CONFLICT = 'a tarefa é de documentação, mas foi aprovada como só leitura: se precisar gravar arquivo, vai ser recusada; replanejar resolve'

const JOB_TEXT: Record<TaskJobStateEnum, string> = {
  [TaskJobStateEnum.ACTIVE]: 'em execução na fila',
  [TaskJobStateEnum.WAITING]: 'aguardando na fila',
  [TaskJobStateEnum.FINISHED]: 'job encerrado',
  [TaskJobStateEnum.MISSING]: 'nenhum job na fila',
}

export type TaskDiagnosisInputType = {
  executionSnapshot: ExecutionSnapshotType
  executionHealth: ExecutionHealthType
  jobState?: TaskJobStateEnum
  timeline: TimelineEntryType[]
  costs: ExecutionCostType[]
  tools: { toolName: string; calls: number }[]
  pendingQuestion?: string
  now: Date
}

export function buildTaskDiagnosis(taskDiagnosisInput: TaskDiagnosisInputType): string {
  const { executionSnapshot, executionHealth, timeline, now } = taskDiagnosisInput
  const nextCheck = NEXT_CHECKS[executionHealth.condition]
  return [
    `*${executionSnapshot.code}* · ${CONDITION_TEXT[executionHealth.condition]}`,
    executionSnapshot.title,
    '',
    '*Confirmado*',
    ...buildFacts(taskDiagnosisInput).map(toBullet),
    ...buildSection('Pode ser (não confirmado)', buildHypotheses(executionHealth.condition, executionSnapshot)),
    ...buildSection('Sem informação', buildUnavailable(taskDiagnosisInput)),
    ...buildSection(
      'Linha do tempo',
      timeline.map((timelineEntry) => `${formatTime(timelineEntry.at, now)} ${timelineEntry.summary.replace(ACTIVITY_KEY, '')}`),
    ),
    ...(nextCheck ? ['', `Próxima checagem: ${nextCheck}.`] : []),
    ...(taskDiagnosisInput.pendingQuestion ? ['', '*Preciso de você:*', taskDiagnosisInput.pendingQuestion] : []),
  ].join('\n')
}

function buildFacts({ executionSnapshot, jobState, costs, tools, now }: TaskDiagnosisInputType): string[] {
  const { agent, executionTaskId } = executionSnapshot
  return [
    `situação da tarefa no NOUS (não é prova de atividade): ${TASK_STATUS_TEXT[executionSnapshot.taskStatus ?? ''] ?? executionSnapshot.taskStatus}`,
    ...(executionTaskId
      ? [
          `execução ${executionSnapshot.attempt} (${executionTaskId.slice(0, 8)}): ${EXECUTION_STATUS_TEXT[executionSnapshot.executionStatus ?? ''] ?? executionSnapshot.executionStatus}`,
        ]
      : ['nenhuma execução criada']),
    ...(jobState && isOpen(executionSnapshot) ? [`fila: ${JOB_TEXT[jobState]}`] : []),
    ...(agent ? [describeAgent(agent, now)] : executionTaskId ? ['nenhum agente rodou nesta execução'] : []),
    ...(executionSnapshot.lastStepKey && executionSnapshot.lastStepAt
      ? [`última etapa: ${executionSnapshot.lastStepKey} às ${formatTime(executionSnapshot.lastStepAt, now)}`]
      : []),
    ...(executionSnapshot.recoveries ? [`recolocada na fila pelo vigia: ${executionSnapshot.recoveries}x`] : []),
    ...(executionSnapshot.cardSyncError ? ['Trello: última tentativa falhou'] : []),
    ...(tools.length ? [`ferramentas: ${tools.map(({ toolName, calls }) => `${toolName} ${calls}x`).join(', ')}`] : []),
    ...(costs.length ? [`consumo da tarefa: ${describeCost(sumCosts(costs))}`] : []),
  ]
}

function buildHypotheses(condition: Condition, executionSnapshot: ExecutionSnapshotType): string[] {
  return [
    ...buildConditionHypotheses(condition, executionSnapshot),
    ...(condition !== Condition.FINISHED && hasReadOnlyConflict(executionSnapshot) ? [READ_ONLY_CONFLICT] : []),
  ]
}

// Tarefa de documentação aprovada como só leitura para no fim, depois de gastar: o Developer altera o arquivo e o escopo recusa.
function hasReadOnlyConflict({ taskType, operationCategory }: ExecutionSnapshotType): boolean {
  return taskType === 'documentation' && policies[operationCategory as Operation]?.access === 'read'
}

function buildConditionHypotheses(condition: Condition, { attempt, taskStatus }: ExecutionSnapshotType): string[] {
  if (condition === Condition.ORPHAN && attempt > 1 && taskStatus !== 'todo') return ['a execução criada pela sua resposta não chegou a entrar na fila']
  if (condition === Condition.ORPHAN) return ['o app reiniciou ou a fila perdeu o job']
  if (condition === Condition.NO_PROGRESS) return ['comando demorado, espera da API do modelo ou agente preso']
  return []
}

function buildUnavailable({ executionSnapshot, jobState, costs }: TaskDiagnosisInputType): string[] {
  const { agent } = executionSnapshot
  return [
    ...(isOpen(executionSnapshot) && !jobState ? ['estado da fila'] : []),
    ...(agent?.status === 'RUNNING' && !agent.heartbeatAt ? ['sinal de vida do agente'] : []),
    ...(executionSnapshot.executionTaskId && !costs.length ? ['consumo (nada registrado)'] : []),
  ]
}

export function describeAgent(agent: AgentActivityType, now: Date): string {
  const name = agent.agentRole + (agent.model ? ` (${agent.model})` : '')
  if (agent.status !== 'RUNNING') return `último agente: ${name}, ${agent.status === 'COMPLETED' ? 'terminou' : 'falhou'}`
  const progress = agent.progressAt ? `último avanço há ${formatDuration(now.getTime() - agent.progressAt.getTime())}` : `último avanço ${UNAVAILABLE}`
  const heartbeat = agent.heartbeatAt ? `sinal de vida há ${formatDuration(now.getTime() - agent.heartbeatAt.getTime())}` : `sinal de vida ${UNAVAILABLE}`
  return `${name} rodando há ${formatDuration(now.getTime() - agent.startedAt.getTime())}, ${progress}, ${heartbeat}`
}

export function describeCondition(condition: Condition): string {
  return CONDITION_TEXT[condition]
}

export function sumCosts(costs: ExecutionCostType[]): ExecutionCostType {
  return costs.reduce((total, cost) => ({
    label: 'total',
    executions: total.executions + cost.executions,
    tokens: total.tokens + cost.tokens,
    cacheReadTokens: total.cacheReadTokens + cost.cacheReadTokens,
    knownCostUsd: total.knownCostUsd + cost.knownCostUsd,
    unknownCostExecutions: total.unknownCostExecutions + cost.unknownCostExecutions,
  }))
}

// Custo desconhecido nunca vira zero: aparece ao lado do que se sabe.
export function describeCost(cost: ExecutionCostType): string {
  const allUnknown = cost.unknownCostExecutions === cost.executions
  const amount = allUnknown ? `custo ${UNAVAILABLE}` : `US$ ${cost.knownCostUsd.toFixed(cost.knownCostUsd < 1 ? 4 : 2)} estimado`
  const unknown = !allUnknown && cost.unknownCostExecutions ? ` + ${cost.unknownCostExecutions} execução(ões) com custo ${UNAVAILABLE}` : ''
  return `${amount}${unknown} · ${formatTokens(cost.tokens)} tokens (${formatTokens(cost.cacheReadTokens)} de cache) · ${cost.executions} execução(ões) de agente`
}

export function buildSection(title: string, lines: string[]): string[] {
  return lines.length ? ['', `*${title}*`, ...lines.map(toBullet)] : []
}

export function formatDuration(durationMs: number): string {
  const minutes = Math.floor(Math.max(0, durationMs) / 60_000)
  if (minutes < 1) return `${Math.floor(Math.max(0, durationMs) / 1000)} s`
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

export function formatTime(date: Date, now: Date): string {
  const time = date.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })
  const day = date.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' })
  return day === now.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }) ? time : `${day} ${time}`
}

function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)} mi`
  return tokens >= 1_000 ? `${(tokens / 1_000).toFixed(1)} mil` : String(tokens)
}

function isOpen({ executionStatus }: ExecutionSnapshotType): boolean {
  return executionStatus === 'QUEUED' || executionStatus === 'RUNNING'
}

function toBullet(line: string): string {
  return '• ' + line
}

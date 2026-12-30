import { shortenText } from '../../../../shared/application/text.shortener.js'
import type { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { describeOperationForOwner } from './project-plan.builder.js'
import type { PlanContractType } from './plan-contract.validator.js'

const SENTENCE_LIMIT = 220
const TITLE_LIMIT = 90
const LISTED_ITEMS = 2
const ITEM_LIMIT = 140

export type PlanMessageType = {
  projectName: string
  revision: number
  demand: ProjectTaskEntity[]
  planContract: PlanContractType
  repositories: string[]
  // Linhas que mudam o que está sendo aprovado (fase do roadmap, cartão de origem): entram inteiras.
  contextLines: string[]
  approvalHint: string
}

// Versão curta para decidir no WhatsApp: o que muda, por quê e o que causa. O texto completo fica na revisão do plano.
// O que pesa na aprovação (tipo de escrita, riscos, hipóteses, limites) aparece sempre, com a conta do que ficou de fora.
export function buildShortPlanMessage(planMessage: PlanMessageType): string {
  const { projectName, revision, demand, planContract, repositories, contextLines, approvalHint } = planMessage
  const { code, objective, title } = demand[0]
  return [
    `Plano pro ${projectName} · revisão ${revision}:`,
    ...contextLines,
    [
      `*O que muda:* ${shortenText(planContract.summary || objective || title, SENTENCE_LIMIT)}`,
      ...(planContract.why ? [`*Por quê:* ${shortenText(planContract.why, SENTENCE_LIMIT)}`] : []),
      ...(planContract.impact ? [`*O que isso causa:* ${shortenText(planContract.impact, SENTENCE_LIMIT)}`] : []),
    ].join('\n'),
    ['*Tarefas:*', ...demand.map(buildTaskLine)].join('\n'),
    [
      describeOperationForOwner(demand[0].operation!.category) + (repositories.length ? ` Repositórios: ${repositories.join(', ')}` : ''),
      ...buildListedLine('Riscos', planContract.risks),
      ...buildListedLine('A confirmar', planContract.assumptions),
      ...buildListedLine('Fora do escopo', planContract.outOfScope),
      `Custo estimado: ${typeof planContract.estimatedCostUsd === 'number' ? 'US$ ' + planContract.estimatedCostUsd.toFixed(2) : 'desconhecido'}`,
    ].join('\n'),
    `Plano completo: *detalhes ${code}*\n${approvalHint}`,
  ].join('\n\n')
}

// Pedido repetido: lembra qual plano está esperando, sem despejar tudo de novo.
export function buildAwaitingPlanReminder(root: ProjectTaskEntity, demand: ProjectTaskEntity[], approvalHint: string): string {
  return [
    'Esse pedido já tem plano esperando sua aprovação:',
    demand.map(buildTaskLine).join('\n'),
    `Plano completo: *detalhes ${root.code}*\n${approvalHint}`,
  ].join('\n\n')
}

function buildTaskLine(task: ProjectTaskEntity): string {
  return `*${task.code}* · ${shortenText(task.title, TITLE_LIMIT)}${task.dueAt ? ' · prazo ' + task.dueAt : ''}`
}

function buildListedLine(label: string, items: string[] | undefined): string[] {
  if (!items?.length) return []
  const hiddenCount = items.length - LISTED_ITEMS
  const listed = items.slice(0, LISTED_ITEMS).map((item) => shortenText(item, ITEM_LIMIT))
  return [`${label}: ${listed.join('; ')}${hiddenCount > 0 ? ` (+${hiddenCount} em detalhes)` : ''}`]
}

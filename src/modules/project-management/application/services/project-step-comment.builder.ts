import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { ProjectExecutionStageEnum as Stage } from '../../domain/enums/project-execution-stage.enum.js'
import type { RecordProjectExecutionStepDTO } from '../dtos/record-project-execution-step.dto.js'

// O Trello aceita até 16384 caracteres por comentário; a margem cobre o código e o rodapé.
const COMMENT_LIMIT = 15000
const LIST_LIMIT = 40

const STAGE_HEADINGS: Record<Stage, string> = {
  [Stage.STARTED]: '▶️ Execução iniciada no NOUS',
  [Stage.PLANNED]: '🧠 Supervisor montou o plano técnico',
  [Stage.QUESTION]: '❓ Developer pediu uma decisão técnica ao Supervisor',
  [Stage.ANSWER]: '🧠 Supervisor respondeu ao Developer',
  [Stage.BLOCKED]: '⛔ Tarefa bloqueada',
  [Stage.DEVELOPED]: '💻 Developer terminou a etapa',
  [Stage.CHANGES_REQUESTED]: '🔍 Reviewer pediu correções',
  [Stage.REVIEW_APPROVED]: '🔍 Reviewer aprovou',
  [Stage.DOCUMENTED]: '📝 Documentation atualizou a documentação',
  [Stage.COMPLETED]: '✅ Tarefa concluída',
  [Stage.FAILED]: '❌ Execução encerrada com falha',
}

export function buildStepComment(taskCode: string, step: RecordProjectExecutionStepDTO): string {
  const sections = [
    `**[${taskCode}] ${STAGE_HEADINGS[step.stage]}**${buildRoundSuffix(step)}`,
    buildTextSection('Motivo', step.failureReason),
    ...buildHandoffSections(step),
    step.handoff ? '' : buildTextSection(step.stage === Stage.BLOCKED ? 'Perguntas em aberto' : 'Resumo', step.resultSummary),
    buildListSection(step.stage === Stage.PLANNED ? 'Passos' : 'Pontos levantados', step.details),
    buildListSection('Arquivos alterados', step.changedFiles),
    buildCostLine(step.totalCostUsd),
  ]
  return redactSecretText(sections.filter(Boolean).join('\n\n')).slice(0, COMMENT_LIMIT)
}

// Decisão técnica no cartão: a pergunta e a decisão registradas, não o resumo do plano.
function buildHandoffSections(step: RecordProjectExecutionStepDTO): string[] {
  if (!step.handoff) return []
  return [buildTextSection('Pergunta', step.handoff.question), buildTextSection('Decisão', step.handoff.answer)]
}

function buildRoundSuffix(step: RecordProjectExecutionStepDTO): string {
  const isReviewStage = step.stage === Stage.CHANGES_REQUESTED || step.stage === Stage.REVIEW_APPROVED
  return isReviewStage && step.reviewRound ? ` · rodada ${step.reviewRound}` : ''
}

function buildTextSection(title: string, text?: string): string {
  return text?.trim() ? `**${title}**\n${text.trim()}` : ''
}

function buildListSection(title: string, items: string[] = []): string {
  if (items.length === 0) return ''
  const visibleItems = items.slice(0, LIST_LIMIT).map((item) => `- ${item}`)
  const hiddenCount = items.length - visibleItems.length
  return `**${title}**\n${visibleItems.join('\n')}${hiddenCount > 0 ? `\n- … e mais ${hiddenCount}` : ''}`
}

function buildCostLine(totalCostUsd?: number): string {
  return totalCostUsd ? `_Custo estimado até aqui: US$ ${totalCostUsd.toFixed(2)}_` : ''
}

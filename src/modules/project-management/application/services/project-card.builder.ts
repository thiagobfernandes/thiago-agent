import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { buildAgentLabelKey, buildPriorityLabelKey, buildTypeLabelKey } from '../../domain/constants/project-board-layout.constant.js'
import { ProjectTaskStatusEnum as Status } from '../../domain/enums/project-task-status.enum.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import type { PlanRevisionType } from '../../domain/types/plan-revision.type.js'

const PRIORITY_NAMES: Record<string, string> = { critical: 'Crítica', high: 'Alta', medium: 'Média', low: 'Baixa' }

export function buildCardName(projectTaskEntity: ProjectTaskEntity): string {
  return redactSecretText(`[${projectTaskEntity.code}] ${projectTaskEntity.title}`)
}

export function buildCardLabelKeys(projectTaskEntity: ProjectTaskEntity, status = projectTaskEntity.status): string[] {
  const labelKeys = [buildTypeLabelKey(projectTaskEntity.type), buildPriorityLabelKey(projectTaskEntity.priority)]
  const stages: Partial<Record<Status, string>> = {
    [Status.IN_DEVELOPMENT]: 'developer',
    [Status.IN_REVIEW]: 'reviewer',
    [Status.DOCUMENTATION]: 'documentation',
    [Status.BLOCKED]: 'project_manager',
    [Status.DONE]: 'finalizer',
  }
  const agent = stages[status] ?? projectTaskEntity.assignedAgent
  return agent ? [...labelKeys, buildAgentLabelKey(agent)] : labelKeys
}

// O dono pediu o escopo completo no cartão, inclusive em projeto profissional; o redator ainda tira credenciais.
// planRevision: só no cartão da tarefa principal. O número é o mesmo que o dono viu no WhatsApp.
export function buildCardDescription(projectTaskEntity: ProjectTaskEntity, dependencyCodes: string[], planRevision?: PlanRevisionType): string {
  const sections = [
    ...buildPlanRevisionSections(planRevision),
    buildTextSection('Objetivo', projectTaskEntity.objective),
    buildTextSection('Descrição', projectTaskEntity.description),
    buildListSection('Requisitos funcionais', projectTaskEntity.functionalRequirements),
    buildListSection('Requisitos técnicos', projectTaskEntity.technicalRequirements),
    buildListSection('Critérios de aceite', projectTaskEntity.acceptanceCriteria),
    buildTextSection('Agente responsável', projectTaskEntity.assignedAgent),
    buildTextSection('Prioridade', PRIORITY_NAMES[projectTaskEntity.priority]),
    buildListSection('Dependências', dependencyCodes),
    buildTextSection('Resultado final', projectTaskEntity.resultSummary),
    buildTextSection('Motivo do bloqueio', projectTaskEntity.blockedReason),
    `_Gerenciado pelo NOUS (Atlas). O status oficial fica no NOUS; mover o cartão aqui não aprova nem inicia execução._`,
  ]
  return redactSecretText(sections.filter(Boolean).join('\n\n'))
}

function buildPlanRevisionSections(planRevision: PlanRevisionType | undefined): string[] {
  if (!planRevision) return []
  const details = planRevision.details
  return [
    buildTextSection('Revisão do plano', String(planRevision.revision) + (planRevision.approvedAt ? ' (aprovada)' : '')),
    buildTextSection('Operação', planRevision.operation),
    buildListSection('Repositórios', planRevision.repositories),
    buildListSection('Fora do escopo', details?.outOfScope ?? []),
    buildListSection('A confirmar', details?.assumptions ?? []),
    buildListSection('Riscos', details?.risks ?? []),
    buildTextSection('Complexidade', [details?.complexity, details?.complexityReason].filter(Boolean).join(' · ')),
  ]
}

function buildTextSection(title: string, text: string | undefined): string {
  return text?.trim() ? `**${title}**\n${text.trim()}` : ''
}

function buildListSection(title: string, items: string[]): string {
  return items.length > 0 ? `**${title}**\n${items.map((item) => `- ${item}`).join('\n')}` : ''
}

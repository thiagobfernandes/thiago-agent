import { ProjectPriorityEnum } from '../enums/project-priority.enum.js'
import { ProjectTaskStatusEnum } from '../enums/project-task-status.enum.js'
import { ProjectTaskTypeEnum } from '../enums/project-task-type.enum.js'

export type BoardListLayoutType = { status: ProjectTaskStatusEnum; name: string }
export type BoardLabelLayoutType = { key: string; name: string; color: string }

export const PROJECT_BOARD_LISTS: readonly BoardListLayoutType[] = [
  { status: ProjectTaskStatusEnum.BACKLOG, name: '01. Backlog' },
  { status: ProjectTaskStatusEnum.PLANNING, name: '02. Planejamento' },
  { status: ProjectTaskStatusEnum.AWAITING_APPROVAL, name: '03. Aguardando aprovação' },
  { status: ProjectTaskStatusEnum.TODO, name: '04. A fazer' },
  { status: ProjectTaskStatusEnum.IN_DEVELOPMENT, name: '05. Em desenvolvimento' },
  { status: ProjectTaskStatusEnum.IN_REVIEW, name: '06. Em revisão' },
  { status: ProjectTaskStatusEnum.DOCUMENTATION, name: '07. Documentação' },
  { status: ProjectTaskStatusEnum.BLOCKED, name: '08. Bloqueado' },
  { status: ProjectTaskStatusEnum.DONE, name: '09. Concluído' },
]

const TYPE_LABELS: Record<ProjectTaskTypeEnum, [string, string]> = {
  [ProjectTaskTypeEnum.FEATURE]: ['Feature', 'green'],
  [ProjectTaskTypeEnum.BUG]: ['Bug', 'red'],
  [ProjectTaskTypeEnum.REFACTORING]: ['Refactoring', 'purple'],
  [ProjectTaskTypeEnum.DOCUMENTATION]: ['Documentation', 'sky'],
  [ProjectTaskTypeEnum.RESEARCH]: ['Research', 'lime'],
  [ProjectTaskTypeEnum.INFRASTRUCTURE]: ['Infrastructure', 'black'],
  [ProjectTaskTypeEnum.TESTING]: ['Testing', 'yellow'],
  [ProjectTaskTypeEnum.TECHNICAL_DEBT]: ['Technical Debt', 'orange'],
  [ProjectTaskTypeEnum.IMPROVEMENT]: ['Improvement', 'blue'],
}

const PRIORITY_LABELS: Record<ProjectPriorityEnum, [string, string]> = {
  [ProjectPriorityEnum.CRITICAL]: ['Critical', 'red'],
  [ProjectPriorityEnum.HIGH]: ['High', 'orange'],
  [ProjectPriorityEnum.MEDIUM]: ['Medium', 'yellow'],
  [ProjectPriorityEnum.LOW]: ['Low', 'green'],
}

// Etiqueta só identifica visualmente: o vínculo oficial tarefa → agente fica no Postgres.
export const AGENT_LABEL_NAMES = {
  project_manager: 'Atlas',
  supervisor: 'Supervisor',
  developer: 'Developer',
  reviewer: 'Reviewer',
  documentation: 'Documentation',
  finalizer: 'Finalizer',
} as const

export function buildTypeLabelKey(projectTaskType: ProjectTaskTypeEnum): string {
  return `type:${projectTaskType}`
}

export function buildPriorityLabelKey(projectPriority: ProjectPriorityEnum): string {
  return `priority:${projectPriority}`
}

export function buildAgentLabelKey(agentRole: string): string {
  return `agent:${agentRole}`
}

export const PROJECT_BOARD_LABELS: readonly BoardLabelLayoutType[] = [
  ...Object.entries(TYPE_LABELS).map(([type, [name, color]]) => ({ key: buildTypeLabelKey(type as ProjectTaskTypeEnum), name, color })),
  ...Object.entries(PRIORITY_LABELS).map(([priority, [name, color]]) => ({ key: buildPriorityLabelKey(priority as ProjectPriorityEnum), name, color })),
  ...Object.entries(AGENT_LABEL_NAMES).map(([agentRole, name]) => ({ key: buildAgentLabelKey(agentRole), name, color: 'pink' })),
]

import type { ExecutionPlanType } from './supervisor/supervisor.types.js'

const EMPTY_LIST_PLACEHOLDER = '(nenhum)'

// en-CA formata como AAAA-MM-DD.
const TODAY_FORMATTER = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })

export function buildPromptSection(title: string, content: string): string {
  return `${title}:\n${content}`
}

export function buildPromptList(items: readonly string[]): string {
  if (items.length === 0) return EMPTY_LIST_PLACEHOLDER
  return items.map((item) => `- ${item}`).join('\n')
}

export function buildPrompt(sections: readonly string[]): string {
  return sections.join('\n\n')
}

export function buildExecutionPlanSection(executionPlan: ExecutionPlanType): string {
  return buildPrompt([
    buildPromptSection('Resumo do plano', executionPlan.summary),
    buildPromptSection('Passos', buildPromptList(executionPlan.steps.map(buildPlanStepText))),
    buildPromptSection('Critérios de aceite', buildPromptList(executionPlan.acceptanceCriteria)),
    buildPromptSection('Caminhos afetados', buildPromptList(executionPlan.affectedPaths)),
  ])
}

function buildPlanStepText(step: ExecutionPlanType['steps'][number]): string {
  const description = `${step.title}: ${step.detail}`
  if (!step.projectGuides?.length) return description
  return `${description}\n  Referências do workspace: ${step.projectGuides.join(', ')}`
}

export function buildTodaySection(): string {
  return buildPromptSection('Data de hoje', TODAY_FORMATTER.format(new Date()))
}

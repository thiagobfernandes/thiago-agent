import type { TaskDetailsType } from '../../domain/types/execution-health.type.js'
import { buildSection } from './diagnosis-text.builder.js'

const MAX_LISTED_FILES = 40

// O diário guarda o que cada etapa devolveu. A forma pode ser de uma versão anterior do app: cada campo é conferido antes de usar.
type RecordType = Record<string, unknown>

export function buildTaskDetails(taskDetails: TaskDetailsType): string {
  const { code, title, objective, planText } = taskDetails
  const plan = findLastField(taskDetails, 'executionPlan')
  const report = findLastField(taskDetails, 'developerReport')
  const review = findLastField(taskDetails, 'reviewVerdict')
  const documentation = findLastField(taskDetails, 'documentationReport')
  if (!plan && !report) return planText ?? [`*${code} · ${title}*`, objective, 'Ainda não há plano nem execução registrados.'].filter(Boolean).join('\n')
  const verification = asRecord(report?.verification)
  return [
    `*${code} · ${title}*`,
    ...(objective && objective !== title ? [objective] : []),
    ...buildTextSection('Plano executado', plan?.summary),
    ...buildSection(
      'Passos',
      asRecords(plan?.steps).map((step) => joinText([step.title, step.detail], ' — ')),
    ),
    ...buildTextSection('O que foi feito', report?.summary),
    ...buildSection('Arquivos alterados', limitFiles(asTexts(report?.changedFiles))),
    ...buildSection(
      'Comandos rodados',
      asRecords(verification?.commands).map((command) => joinText([command.command, describeCommandResult(command.result)], ': ')),
    ),
    ...buildSection('Sem verificar', asTexts(verification?.gaps)),
    ...buildReviewSection(review),
    ...buildTextSection('Documentação', documentation?.summary),
    ...buildSection('Documentos atualizados', limitFiles(asTexts(documentation?.updatedFiles))),
    ...buildSection('Decisões para registrar', asTexts(documentation?.decisionProposals)),
  ].join('\n')
}

function buildReviewSection(review: RecordType | undefined): string[] {
  if (!review) return []
  if (review.approved === true) return buildTextSection('Revisão', 'Aprovada.')
  return buildSection(
    'Revisão com pontos em aberto',
    asRecords(review.issues).map((issue) => joinText([issue.file, issue.detail], ': ')),
  )
}

function buildTextSection(title: string, text: unknown): string[] {
  return typeof text === 'string' && text.trim() ? ['', `*${title}*`, text.trim()] : []
}

function describeCommandResult(result: unknown): string {
  if (result === 'passed') return 'passou'
  return result === 'failed' ? 'falhou' : 'não rodou'
}

function limitFiles(files: string[]): string[] {
  const hiddenCount = files.length - MAX_LISTED_FILES
  return hiddenCount > 0 ? [...files.slice(0, MAX_LISTED_FILES), `e mais ${hiddenCount}`] : files
}

function findLastField({ steps }: TaskDetailsType, field: string): RecordType | undefined {
  return asRecord(steps.findLast(({ result }) => asRecord(result?.[field]))?.result[field])
}

function asRecord(value: unknown): RecordType | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as RecordType) : undefined
}

function asRecords(value: unknown): RecordType[] {
  return Array.isArray(value) ? value.map(asRecord).filter((item): item is RecordType => item !== undefined) : []
}

function asTexts(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function joinText(parts: unknown[], separator: string): string {
  return parts.filter((part) => typeof part === 'string' && part).join(separator)
}

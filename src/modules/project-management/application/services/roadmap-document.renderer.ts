import { MAX_ROADMAP_ITEMS_PER_PHASE, MAX_ROADMAP_PHASES } from '../../../agents/index.js'

export type RoadmapDraftType = {
  title: string
  context?: string
  phases: { title: string; items: { text: string; acceptanceCriteria: string[] }[] }[]
}

const SLUG_LIMIT = 50
const MAX_CRITERIA = 3

// Escreve no formato que o "siga" entende (ver roadmap-document.parser.ts). Texto vindo do modelo vira uma linha só,
// sem marcação que quebraria o parser (cabeçalho ou checkbox no meio do item).
export function renderRoadmapDocument(roadmapDraft: RoadmapDraftType, projectName: string, generatedOn: string): string {
  const phases = normalizeRoadmapPhases(roadmapDraft)
  return [
    '# ' + toLine(roadmapDraft.title),
    '',
    `Projeto: ${projectName}. Gerado pelo Atlas em ${generatedOn}. Revise e edite à vontade antes de mandar seguir.`,
    ...(roadmapDraft.context ? ['', toLine(roadmapDraft.context)] : []),
    ...phases.flatMap((phase, index) => ['', '## ' + normalizePhaseTitle(phase.title, index), ...phase.items.flatMap(renderItem)]),
    '',
  ].join('\n')
}

export function normalizeRoadmapPhases(roadmapDraft: RoadmapDraftType): RoadmapDraftType['phases'] {
  return roadmapDraft.phases
    .map((phase) => ({ ...phase, items: phase.items.filter((item) => toLine(item.text)).slice(0, MAX_ROADMAP_ITEMS_PER_PHASE) }))
    .filter((phase) => phase.items.length)
    .slice(0, MAX_ROADMAP_PHASES)
}

export function buildRoadmapFileName(title: string, generatedOn: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_LIMIT)
    .replace(/-+$/, '')
  return `docs/roadmaps/${generatedOn}-${slug || 'roadmap'}.md`
}

function renderItem(item: RoadmapDraftType['phases'][number]['items'][number]): string[] {
  const criteria = item.acceptanceCriteria.map(toLine).filter(Boolean).slice(0, MAX_CRITERIA)
  return ['- [ ] ' + toLine(item.text), ...criteria.map((criterion) => '  - ' + criterion)]
}

function normalizePhaseTitle(title: string, index: number): string {
  const line = toLine(title)
  return /^fase\s+\d+/i.test(line) ? line : `Fase ${index + 1} — ${line || 'sem título'}`
}

function toLine(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^(?:#+|[-*]\s*\[[ xX]\]|[-*])\s*/, '')
    .trim()
}

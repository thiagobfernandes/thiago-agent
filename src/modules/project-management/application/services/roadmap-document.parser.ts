export type RoadmapItemType = { text: string; details: string[]; done: boolean }
export type RoadmapPhaseType = { title: string; items: RoadmapItemType[] }

const PHASE_HEADING = /^##\s+(.+?)\s*#*\s*$/
const CHECKLIST_ITEM = /^[-*]\s+\[([ xX])\]\s+(.+?)\s*$/
const DETAIL_LINE = /^\s{2,}(?:[-*]\s+(?:\[[ xX]\]\s+)?)?(.+?)\s*$/

// O documento é o plano: cada `## título` é uma fase e cada `- [ ] item` de primeiro nível é uma tarefa, na ordem.
// Linhas recuadas logo abaixo do item viram detalhes (critérios de aceite). Sem nenhum `##`, o documento inteiro é uma fase.
export function parseRoadmapDocument(markdown: string, fallbackTitle: string): RoadmapPhaseType[] {
  const phases: RoadmapPhaseType[] = []
  let currentPhase: RoadmapPhaseType | undefined
  let currentItem: RoadmapItemType | undefined
  for (const line of markdown.split(/\r?\n/)) {
    const heading = PHASE_HEADING.exec(line)
    if (heading) {
      currentPhase = { title: heading[1], items: [] }
      phases.push(currentPhase)
      currentItem = undefined
      continue
    }
    const item = CHECKLIST_ITEM.exec(line)
    if (item) {
      if (!currentPhase) phases.push((currentPhase = { title: fallbackTitle, items: [] }))
      currentItem = { text: item[2], details: [], done: item[1].toLowerCase() === 'x' }
      currentPhase.items.push(currentItem)
      continue
    }
    const detail = currentItem && DETAIL_LINE.exec(line)
    if (detail) currentItem?.details.push(detail[1])
    else if (line.trim()) currentItem = undefined
  }
  return phases.filter((phase) => phase.items.length)
}

// A próxima fase é a primeira com item aberto; as anteriores precisam estar todas marcadas.
export function findNextRoadmapPhase(phases: RoadmapPhaseType[]): { phase: RoadmapPhaseType; number: number } | undefined {
  const index = phases.findIndex((phase) => phase.items.some((item) => !item.done))
  return index < 0 ? undefined : { phase: phases[index], number: index + 1 }
}

// Marca o item como feito no texto do documento. Devolve undefined se o item não estiver mais aberto (documento mudou).
export function markRoadmapItemDone(markdown: string, itemText: string): string | undefined {
  const lines = markdown.split('\n')
  const index = lines.findIndex((line) => {
    const item = CHECKLIST_ITEM.exec(line.replace(/\r$/, ''))
    return item !== null && item[1] === ' ' && item[2] === itemText
  })
  if (index < 0) return undefined
  lines[index] = lines[index].replace('[ ]', '[x]')
  return lines.join('\n')
}

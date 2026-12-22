import { PlannedTaskAgentEnum, PlannedTaskPriorityEnum, PlannedTaskTypeEnum, type PlannedTaskType } from '../../../agents/index.js'
import type { RoadmapItemType, RoadmapPhaseType } from './roadmap-document.parser.js'

export const MAX_ROADMAP_PHASE_TASKS = 12
const TITLE_LIMIT = 120

export type RoadmapPhasePlanType = { documentPath: string; phaseTitle: string; phaseNumber: number; phaseCount: number; items: RoadmapItemType[] }

export function buildRoadmapPhasePlan(documentPath: string, phases: RoadmapPhaseType[], phaseNumber: number): RoadmapPhasePlanType {
  const phase = phases[phaseNumber - 1]
  return { documentPath, phaseTitle: phase.title, phaseNumber, phaseCount: phases.length, items: phase.items.filter((item) => !item.done) }
}

// O pedido sintético diz o que é (implementar) para a operação sair como desenvolvimento, sem modelo no planejamento.
export function buildRoadmapRequest(roadmapPhasePlan: RoadmapPhasePlanType): string {
  return `Implemente a ${roadmapPhasePlan.phaseTitle} do roadmap ${roadmapPhasePlan.documentPath} (${roadmapPhasePlan.items.length} itens, na ordem).`
}

// Cada item aberto vira uma tarefa, em sequência (cada uma depende da anterior). Os detalhes do item são os critérios de aceite.
export function buildRoadmapTasks(roadmapPhasePlan: RoadmapPhasePlanType): PlannedTaskType[] {
  return roadmapPhasePlan.items.map((item, index) => ({
    ref: 'item-' + (index + 1),
    title: item.text.slice(0, TITLE_LIMIT),
    objective: item.text,
    description: buildItemDescription(roadmapPhasePlan, item, index),
    type: PlannedTaskTypeEnum.IMPROVEMENT,
    priority: PlannedTaskPriorityEnum.MEDIUM,
    assignedAgent: PlannedTaskAgentEnum.DEVELOPER,
    functionalRequirements: [],
    technicalRequirements: [],
    acceptanceCriteria: item.details.length
      ? item.details
      : [`Item "${item.text.slice(0, TITLE_LIMIT)}" entregue como descrito no roadmap, com build e testes passando.`],
    checklist: ['Ler a fase no roadmap antes de começar', 'Implementar o item', 'Rodar build e testes'],
    dependsOn: index ? ['item-' + index] : [],
  }))
}

function buildItemDescription(roadmapPhasePlan: RoadmapPhasePlanType, item: RoadmapItemType, index: number): string {
  return [
    `Roadmap ${roadmapPhasePlan.documentPath} · ${roadmapPhasePlan.phaseTitle} · item ${index + 1} de ${roadmapPhasePlan.items.length}: ${item.text}`,
    ...item.details.map((detail) => '- ' + detail),
    `Leia a seção "${roadmapPhasePlan.phaseTitle}" de ${roadmapPhasePlan.documentPath} antes de implementar e faça só este item. O Atlas marca o item no documento quando a tarefa terminar.`,
  ].join('\n')
}

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ConversationSummarizerDefinition } from './conversation-summarizer/conversation-summarizer.definition.js'
import { ConversationalDefinition } from './conversational/conversational.definition.js'
import { DeveloperDefinition, ResearchDefinition, TextDeliveryDefinition, ValidationDefinition } from './developer/developer.definition.js'
import { DocumentationDefinition } from './documentation/documentation.definition.js'
import { FinalizerDefinition } from './finalizer/finalizer.definition.js'
import { LearningPathArchitectDefinition } from './learning-path-architect/learning-path-architect.definition.js'
import { MastersAdvisorDefinition } from './masters-advisor/masters-advisor.definition.js'
import {
  ProjectManagerAnswerDefinition,
  ProjectManagerPlanningDefinition,
  ProjectManagerRoadmapDefinition,
} from './project-manager/project-manager.definition.js'
import { ReviewerDefinition } from './reviewer/reviewer.definition.js'
import { StudyGuideDefinition } from './study-guide/study-guide.definition.js'
import { SupervisorDefinition } from './supervisor/supervisor.definition.js'
import { measureAgentContext } from './agent-context.footprint.js'
import { ArgosAdvisorDefinition } from './argos/argos-advisor.definition.js'

import { buildDebateOpinionDefinition } from './debate/debate-opinion.definition.js'
import { DebatePerspectiveEnum } from './debate/debate-perspective.enum.js'
import { DebateSynthesisDefinition } from './debate/debate-synthesis.definition.js'
const definitions = {
  james: ConversationalDefinition,
  summarizer: ConversationSummarizerDefinition,
  supervisor: SupervisorDefinition,
  developer: DeveloperDefinition,
  research: ResearchDefinition,
  textDelivery: TextDeliveryDefinition,
  validation: ValidationDefinition,
  reviewer: ReviewerDefinition,
  documentation: DocumentationDefinition,
  finalizer: FinalizerDefinition,
  learningPath: LearningPathArchitectDefinition,
  studyGuide: StudyGuideDefinition,
  mastersAdvisor: MastersAdvisorDefinition,
  atlasPlanning: ProjectManagerPlanningDefinition,
  atlasConversation: ProjectManagerAnswerDefinition,
  atlasRoadmap: ProjectManagerRoadmapDefinition,
  debateRisk: buildDebateOpinionDefinition(DebatePerspectiveEnum.RISK),
  debateSynthesis: DebateSynthesisDefinition,
}

// Teto do contexto fixo (system prompt + conhecimento, em caracteres), medido em 22/12/2026 com folga de ~10%.
// Subir um teto é decisão consciente: registre o motivo em docs/nous/decisoes.md (RM-022).
const CONTEXT_BUDGET_CHARS: Record<keyof typeof definitions, number> = {
  james: 26_500,
  summarizer: 9_000,
  supervisor: 18_500,
  developer: 32_000,
  research: 13_500,
  textDelivery: 11_500,
  validation: 19_500,
  reviewer: 31_500,
  documentation: 12_500,
  finalizer: 12_500,
  learningPath: 19_500,
  studyGuide: 17_500,
  mastersAdvisor: 17_500,
  atlasPlanning: 34_000,
  atlasConversation: 18_000,
  atlasRoadmap: 34_000,
  debateRisk: 9_000,
  debateSynthesis: 9_000,
}

// Mesmo arranjo do módulo knowledge: `categoria/nome.md` ou, para skills, `skills/nome/SKILL.md`.
async function readKnowledgeText(knowledgeId: string): Promise<string> {
  const filePath = knowledgeId.startsWith('skills/') ? path.join('knowledge', knowledgeId, 'SKILL.md') : path.join('knowledge', `${knowledgeId}.md`)
  return readFile(filePath, 'utf8')
}

async function readKnowledgeSizes(): Promise<Map<string, number>> {
  const knowledgeIds = new Set(Object.values(definitions).flatMap((definition) => [...(definition.knowledge ?? [])]))
  const entries = await Promise.all([...knowledgeIds].map(async (knowledgeId) => [knowledgeId, (await readKnowledgeText(knowledgeId)).length] as const))
  return new Map(entries)
}

describe('contexto fixo por agente (RM-022)', () => {
  let footprints: Record<string, ReturnType<typeof measureAgentContext>>

  beforeAll(async () => {
    const knowledgeSizes = await readKnowledgeSizes()
    footprints = Object.fromEntries(Object.entries(definitions).map(([key, definition]) => [key, measureAgentContext(definition, knowledgeSizes)]))
  })

  it.each(Object.keys(CONTEXT_BUDGET_CHARS) as (keyof typeof definitions)[])('%s fica dentro do teto de contexto fixo', (key) => {
    expect(footprints[key].totalChars).toBeLessThanOrEqual(CONTEXT_BUDGET_CHARS[key])
  })

  it('conversa curta não carrega o planejamento completo do Atlas', () => {
    const planningOnly = footprints.atlasPlanning.knowledge.filter((knowledgeId) => !footprints.atlasConversation.knowledge.includes(knowledgeId))
    expect(planningOnly).toEqual(expect.arrayContaining(['project-management/project-planning', 'project-management/task-decomposition']))
    for (const conversational of [footprints.james, footprints.atlasConversation, footprints.summarizer])
      expect(conversational.knowledge.some((knowledgeId) => planningOnly.includes(knowledgeId))).toBe(false)
    expect(footprints.atlasConversation.totalChars).toBeLessThan(footprints.atlasPlanning.totalChars)
  })

  // Decisão do dono (28/12/2026): todo agente sabe que git, pasta e instalação são com o Hermes. Resumo e debate não agem nem orientam.
  it('todo agente que trabalha ou conversa com o dono sabe pedir ao Hermes', () => {
    const withoutMachine = ['summarizer', 'debateRisk', 'debateSynthesis']
    for (const [key, footprint] of Object.entries(footprints)) expect(footprint.knowledge.includes('global/hermes'), key).toBe(!withoutMachine.includes(key))
    expect(ArgosAdvisorDefinition.knowledge).toContain('global/hermes')
  })

  it('métodos longos de implementação ficam sob demanda e a revisão mantém os critérios obrigatórios sempre carregados', () => {
    expect(footprints.developer.onDemandSkills).toEqual(expect.arrayContaining(['systematic-debugging', 'test-driven-development']))
    expect(footprints.developer.knowledge).not.toContain('skills/debugging')
    expect(footprints.reviewer.knowledge).toContain('skills/code-review')
  })
})

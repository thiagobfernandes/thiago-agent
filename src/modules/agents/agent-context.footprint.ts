import type { AgentDefinitionType } from '../../shared/agent-kit/domain/agent-definition.type.js'

export type AgentContextFootprintType = {
  name: string
  systemPromptChars: number
  knowledgeChars: number
  totalChars: number
  // Estimativa de 4 caracteres por token: serve para comparar agentes e versões, não para cobrar.
  estimatedTokens: number
  knowledge: string[]
  onDemandSkills: string[]
}

const CHARS_PER_TOKEN = 4

type FootprintDefinitionType = Pick<AgentDefinitionType, 'name' | 'systemPrompt' | 'knowledge' | 'skills'>

// Contexto fixo de cada execução: system prompt e conhecimento (sempre carregados). Skills entram só pelo nome e pela
// descrição; o texto delas é aberto sob demanda e aparece na telemetria como ferramenta `Skill`.
export function measureAgentContext(definition: FootprintDefinitionType, knowledgeSizes: ReadonlyMap<string, number>): AgentContextFootprintType {
  const knowledge = [...(definition.knowledge ?? [])]
  const knowledgeChars = knowledge.reduce((total, knowledgeId) => total + (knowledgeSizes.get(knowledgeId) ?? 0), 0)
  const totalChars = definition.systemPrompt.length + knowledgeChars
  return {
    name: definition.name,
    systemPromptChars: definition.systemPrompt.length,
    knowledgeChars,
    totalChars,
    estimatedTokens: Math.round(totalChars / CHARS_PER_TOKEN),
    knowledge,
    onDemandSkills: [...(definition.skills ?? [])],
  }
}

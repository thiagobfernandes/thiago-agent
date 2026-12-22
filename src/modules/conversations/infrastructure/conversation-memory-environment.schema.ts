import Joi from 'joi'

export type ConversationMemoryEnvironmentType = {
  CONVERSATION_MEMORY_ENABLED: boolean
  CONVERSATION_MEMORY_CONTEXT_CHARS: number
}

// Desligar a memória não afeta status nem aprovação: elas vêm do banco de tarefas, não da memória.
export const ConversationMemoryEnvironmentSchema = Joi.object<ConversationMemoryEnvironmentType>({
  CONVERSATION_MEMORY_ENABLED: Joi.boolean().default(true),
  CONVERSATION_MEMORY_CONTEXT_CHARS: Joi.number().integer().min(0).default(2000),
})

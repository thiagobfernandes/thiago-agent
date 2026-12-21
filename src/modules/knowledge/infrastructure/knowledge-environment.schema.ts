import Joi from 'joi'

export type KnowledgeEnvironmentType = {
  KNOWLEDGE_PATH: string
}

export const KnowledgeEnvironmentSchema = Joi.object<KnowledgeEnvironmentType>({
  KNOWLEDGE_PATH: Joi.string().empty('').default('knowledge'),
})

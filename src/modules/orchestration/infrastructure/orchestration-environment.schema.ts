import Joi from 'joi'

export type OrchestrationEnvironmentType = {
  PROJECT_MAX_CONCURRENCY: number
  AGENT_WORKSPACE_PATH: string
}

export const OrchestrationEnvironmentSchema = Joi.object<OrchestrationEnvironmentType>({
  PROJECT_MAX_CONCURRENCY: Joi.number().integer().min(1).max(16).default(1),
  AGENT_WORKSPACE_PATH: Joi.string().required(),
})

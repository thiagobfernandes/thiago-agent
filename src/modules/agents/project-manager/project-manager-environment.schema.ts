import Joi from 'joi'

export type ProjectManagerEnvironmentType = {
  AGENT_PROJECT_MANAGER_MODEL: string
  AGENT_PROJECT_MANAGER_PLANNING_MODEL: string
}

// Vazio: consulta usa AGENT_ECONOMY_MODEL e planejamento usa ANTHROPIC_MODEL.
export const ProjectManagerEnvironmentSchema = Joi.object<ProjectManagerEnvironmentType>({
  AGENT_PROJECT_MANAGER_MODEL: Joi.string().trim().allow('').default('haiku'),
  AGENT_PROJECT_MANAGER_PLANNING_MODEL: Joi.string().trim().allow('').default(''),
})

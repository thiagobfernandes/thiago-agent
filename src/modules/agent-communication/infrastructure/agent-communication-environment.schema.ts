import Joi from 'joi'

export type AgentCommunicationEnvironmentType = {
  AGENT_COMMUNICATION_ENABLED: boolean
  AGENT_COMMUNICATION_MAX_MESSAGES: number
  AGENT_COMMUNICATION_MAX_ROUNDS: number
}

export const AgentCommunicationEnvironmentSchema = Joi.object<AgentCommunicationEnvironmentType>({
  AGENT_COMMUNICATION_ENABLED: Joi.boolean().default(true),
  AGENT_COMMUNICATION_MAX_MESSAGES: Joi.number().integer().min(1).default(30),
  AGENT_COMMUNICATION_MAX_ROUNDS: Joi.number().integer().min(1).default(5),
})

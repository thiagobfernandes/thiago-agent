import Joi from 'joi'

export type DevSessionsEnvironmentType = {
  AGENT_DEV_SESSIONS_ENABLED: boolean
  AGENT_TASK_WORKTREES_PATH: string
}

export const DevSessionsEnvironmentSchema = Joi.object<DevSessionsEnvironmentType>({
  AGENT_DEV_SESSIONS_ENABLED: Joi.boolean().empty('').default(false),
  // A mesma raiz das tarefas de projeto: as sessões ficam ao lado, com o prefixo "dev-".
  AGENT_TASK_WORKTREES_PATH: Joi.string().empty('').default('../nous-worktrees'),
})

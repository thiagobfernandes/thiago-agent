import Joi from 'joi'

export type FinalizerEnvironmentType = {
  AGENT_FINALIZER_MODEL: string
}

export const FinalizerEnvironmentSchema = Joi.object<FinalizerEnvironmentType>({
  AGENT_FINALIZER_MODEL: Joi.string().trim().empty('').default('sonnet'),
})

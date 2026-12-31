import Joi from 'joi'

export type StudioEnvironmentType = {
  STUDIO_API_TOKEN: string
}

// Vazio = API do Studio desligada (responde 404).
export const StudioEnvironmentSchema = Joi.object<StudioEnvironmentType>({
  STUDIO_API_TOKEN: Joi.string().allow('').min(32).default(''),
})

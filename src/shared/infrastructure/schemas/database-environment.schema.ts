import Joi from 'joi'

export type DatabaseEnvironmentType = {
  DB_HOST: string
  DB_PORT: number
  DB_USER: string
  DB_PASSWORD: string
  DB_NAME: string
  DB_SYNCHRONIZE: boolean
}

export const DatabaseEnvironmentSchema = Joi.object<DatabaseEnvironmentType>({
  DB_HOST: Joi.string().required(),
  DB_PORT: Joi.number().default(5432),
  DB_USER: Joi.string().required(),
  DB_PASSWORD: Joi.string().required(),
  DB_NAME: Joi.string().required(),
  DB_SYNCHRONIZE: Joi.boolean().default(false),
})

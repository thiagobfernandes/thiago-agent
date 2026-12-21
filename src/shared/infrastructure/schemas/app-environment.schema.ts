import Joi from 'joi'

export type AppEnvironmentType = {
  PORT: number
  NODE_ENV: 'development' | 'test' | 'production'
}

export const AppEnvironmentSchema = Joi.object<AppEnvironmentType>({
  PORT: Joi.number().default(3000),
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
})

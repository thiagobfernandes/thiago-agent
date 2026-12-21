import Joi from 'joi'

export type RedisEnvironmentType = {
  REDIS_HOST: string
  REDIS_PORT: number
  REDIS_PASSWORD?: string
}

export const RedisEnvironmentSchema = Joi.object<RedisEnvironmentType>({
  REDIS_HOST: Joi.string().required(),
  REDIS_PORT: Joi.number().default(6379),
  REDIS_PASSWORD: Joi.string().allow('').optional(),
})

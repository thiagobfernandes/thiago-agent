import 'dotenv/config'
import Joi from 'joi'

export function createEnvironment<T>(environmentSchema: Joi.ObjectSchema<T>): T {
  const { value, error } = environmentSchema.validate(process.env, { allowUnknown: true, stripUnknown: true, abortEarly: false })
  if (error) {
    throw new Error(`Invalid environment: ${error.details.map((detail) => detail.message).join(', ')}`)
  }
  return value
}

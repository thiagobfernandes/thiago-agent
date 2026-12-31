import Joi from 'joi'

export type AppEnvironmentType = {
  PORT: number
  NODE_ENV: 'development' | 'test' | 'production'
  APP_SINGLE_INSTANCE_LOCK: boolean
  APP_SINGLE_INSTANCE_WAIT_MS: number
}

export const AppEnvironmentSchema = Joi.object<AppEnvironmentType>({
  PORT: Joi.number().default(3000),
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  // Um processo por banco: o segundo espera o primeiro sair e, se não sair, não sobe (WhatsApp e fila são exclusivos).
  APP_SINGLE_INSTANCE_LOCK: Joi.boolean().empty('').default(true),
  APP_SINGLE_INSTANCE_WAIT_MS: Joi.number().integer().min(0).empty('').default(20000),
})

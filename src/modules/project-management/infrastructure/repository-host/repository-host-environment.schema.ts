import Joi from 'joi'

export const ACCESS_TOKEN_ENV_PATTERN = /^[A-Z][A-Z0-9_]*_ACCESS_TOKEN$/

// Os tokens são declarados por projeto (ORBITA_ACCESS_TOKEN, NIMBUS_ACCESS_TOKEN...): o nome vem do catálogo, o valor só do .env.
export type RepositoryHostEnvironmentType = { REPOSITORY_HOST_TIMEOUT_MS: number } & Record<string, string | number | undefined>

export const RepositoryHostEnvironmentSchema = Joi.object<RepositoryHostEnvironmentType>({
  REPOSITORY_HOST_TIMEOUT_MS: Joi.number().integer().min(1000).default(15000),
}).pattern(ACCESS_TOKEN_ENV_PATTERN, Joi.string().trim().allow(''))

import Joi from 'joi'

export type AcademicSearchEnvironmentType = {
  OPENALEX_API_KEY?: string
}

export const AcademicSearchEnvironmentSchema = Joi.object<AcademicSearchEnvironmentType>({
  OPENALEX_API_KEY: Joi.string().empty(''),
})

import Joi from 'joi'

export type ProfileEnvironmentType = {
  PROFILE_PATH: string
}

export const ProfileEnvironmentSchema = Joi.object<ProfileEnvironmentType>({
  PROFILE_PATH: Joi.string().empty('').default('storage/profile'),
})

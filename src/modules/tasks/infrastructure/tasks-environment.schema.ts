import Joi from 'joi'

export type TasksEnvironmentType = {
  TASKS_API_KEY: string
}

export const TasksEnvironmentSchema = Joi.object<TasksEnvironmentType>({
  TASKS_API_KEY: Joi.string().min(32).required(),
})

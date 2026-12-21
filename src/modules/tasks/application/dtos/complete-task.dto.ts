import { TaskCompletionType } from '../../domain/types/task-completion.type.js'

export type CompleteTaskDTO = TaskCompletionType & { taskId: string }

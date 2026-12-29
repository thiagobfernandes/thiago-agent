import { StrategicTaskContentType, StrategicTaskInputType, StrategicTaskStatusEnum, StrategicTaskType } from '../types/strategic-task.type.js'

// Gestão estratégica (tbfernandes): metas e tarefas pessoais/profissionais do dono.
export abstract class StrategicTrackerPort {
  abstract read(name: 'list_projects' | 'list_tasks' | 'list_goals' | 'list_sprints' | 'list_milestones', args: Record<string, string>): Promise<unknown>
  abstract isEnabled(): boolean
  abstract listTasks(projectId?: string): Promise<StrategicTaskType[]>
  abstract createTask(strategicTaskInput: StrategicTaskInputType): Promise<StrategicTaskType>
  abstract updateTask(taskId: string, strategicTaskContent: StrategicTaskContentType): Promise<void>
  abstract changeTaskStatus(taskId: string, status: StrategicTaskStatusEnum): Promise<void>
}

import { DeliverTaskWorkspacePropsType, PrepareTaskWorkspacePropsType, TaskDeliveryType, TaskWorkspaceType } from '../types/task-workspace.type.js'

export abstract class TaskWorkspacePort {
  // undefined quando o diretório do projeto não é repositório git: a tarefa segue no próprio diretório.
  abstract prepare(prepareTaskWorkspaceProps: PrepareTaskWorkspacePropsType): Promise<TaskWorkspaceType | undefined>
  abstract deliver(taskWorkspace: TaskWorkspaceType, deliverTaskWorkspaceProps: DeliverTaskWorkspacePropsType): Promise<TaskDeliveryType>
}

import type {
  AgentActivityType,
  ExecutionCostQueryType,
  ExecutionCostType,
  ExecutionRecoveryType,
  ExecutionSnapshotType,
  FlowMetricsType,
  TaskDetailsType,
  TimelineEntryType,
} from '../types/execution-health.type.js'

export abstract class ExecutionHealthRepositoryPort {
  // Execuções vigentes ainda abertas e tarefas em andamento, uma linha por tarefa.
  abstract findOpenExecutions(): Promise<ExecutionSnapshotType[]>
  abstract findByTaskCode(code: string): Promise<ExecutionSnapshotType | undefined>
  abstract findTaskDetails(code: string): Promise<TaskDetailsType | undefined>
  abstract findRunningAgents(): Promise<AgentActivityType[]>
  abstract findTimeline(projectTaskId: string, limit: number): Promise<TimelineEntryType[]>
  abstract findToolUsage(executionTaskId: string): Promise<{ toolName: string; calls: number }[]>
  abstract findCosts(executionCostQuery: ExecutionCostQueryType): Promise<ExecutionCostType[]>
  abstract findFlowMetrics(since: Date): Promise<FlowMetricsType>
  abstract findRecoveriesSince(since: Date): Promise<(ExecutionRecoveryType & { taskCode?: string })[]>
  // false quando a mesma ação já foi registrada por outra varredura.
  abstract appendRecovery(executionRecovery: ExecutionRecoveryType): Promise<boolean>
  // Agente sem sinal de vida: o processo que rodava ele não existe mais. O consumo fica como desconhecido.
  abstract interruptStaleAgents(staleBefore: Date): Promise<number>
}

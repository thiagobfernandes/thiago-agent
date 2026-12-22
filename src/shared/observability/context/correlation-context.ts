import { AsyncLocalStorage } from 'node:async_hooks'

export type CorrelationContextType = {
  requestId?: string
  jobId?: string
  taskId?: string
  trelloCardId?: string
  projectId?: string
  projectAgents?: string[]
  projectTools?: Partial<Record<string, readonly import('../../agent-kit/domain/agent-tool.js').AgentCustomToolType[]>>
  policy?: import('../../agent-kit/domain/operation-policy.js').ExecutionPolicy
  planningProject?: { slug: string; professional: boolean }
  executionId?: string
  sessionId?: string
  agentId?: string
  agentRole?: string
}

export class CorrelationContext {
  private static readonly storage = new AsyncLocalStorage<CorrelationContextType>()

  static run<Result>(correlationContext: CorrelationContextType, callback: () => Result): Result {
    return CorrelationContext.storage.run({ ...CorrelationContext.get(), ...correlationContext }, callback)
  }

  static get(): CorrelationContextType {
    return CorrelationContext.storage.getStore() ?? {}
  }

  static assign(correlationContext: CorrelationContextType): void {
    const currentContext = CorrelationContext.storage.getStore()
    if (currentContext) {
      Object.assign(currentContext, correlationContext)
    }
  }
}

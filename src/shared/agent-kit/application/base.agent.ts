import { AgentDefinitionType } from '../domain/agent-definition.type.js'
import { AgentExecutionResultType, AgentRunContextType } from '../domain/agent-execution.type.js'
import { AgentRuntimePort } from './ports/agent-runtime.port.js'

export abstract class BaseAgent<Input, Output = string> {
  protected abstract readonly definition: AgentDefinitionType<Output>

  constructor(private readonly agentRuntime: AgentRuntimePort) {}

  get name(): string {
    return this.definition.name
  }

  async execute(input: Input, context: AgentRunContextType = {}): Promise<AgentExecutionResultType<Output>> {
    return this.agentRuntime.run<Output>(this.definitionFor(input), {
      prompt: this.buildPrompt(input),
      taskId: context.taskId,
      workspacePath: context.workspacePath,
      sessionId: context.sessionId,
      account: context.account,
      ...(context.abortController ? { abortController: context.abortController } : {}),
    })
  }

  protected definitionFor(_input: Input): AgentDefinitionType<Output> {
    return this.definition
  }

  protected abstract buildPrompt(input: Input): string
}

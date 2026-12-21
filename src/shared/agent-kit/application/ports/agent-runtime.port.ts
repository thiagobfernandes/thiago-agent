import { AgentDefinitionType } from '../../domain/agent-definition.type.js'
import { AgentExecutionInputType, AgentExecutionResultType } from '../../domain/agent-execution.type.js'

export abstract class AgentRuntimePort {
  abstract run<Output>(definition: AgentDefinitionType<Output>, input: AgentExecutionInputType): Promise<AgentExecutionResultType<Output>>
}

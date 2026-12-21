import { AgentExecutionResultType, AgentRunContextType } from '../../domain/agent-execution.type.js'
import { BaseAgent } from '../base.agent.js'

type AgentNodeOptionsType<State, Input, Output> = {
  agent: BaseAgent<Input, Output>
  mapInput: (state: State) => Input
  mapOutput: (result: AgentExecutionResultType<Output>, state: State) => Partial<State>
  mapContext?: (state: State) => AgentRunContextType
}

export function createAgentNode<State, Input, Output>(options: AgentNodeOptionsType<State, Input, Output>) {
  return async (state: State): Promise<Partial<State>> => {
    const context = options.mapContext ? options.mapContext(state) : {}
    const result = await options.agent.execute(options.mapInput(state), context)
    return options.mapOutput(result, state)
  }
}

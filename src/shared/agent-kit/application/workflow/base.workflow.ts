import { RunnableConfig } from '@langchain/core/runnables'

export type WorkflowStepType<State> = {
  nodeName: string
  stateUpdate: Partial<State>
}

export type WorkflowStepListenerType<State> = (workflowStep: WorkflowStepType<State>) => Promise<void> | void

type WorkflowStreamConfigType = RunnableConfig & { streamMode: ['updates', 'values'] }

export type CompiledWorkflowGraphType<State> = {
  invoke(input: Partial<State>, config?: RunnableConfig): Promise<State>
  stream(input: Partial<State>, config: WorkflowStreamConfigType): Promise<AsyncIterable<unknown>>
}

export abstract class BaseWorkflow<State> {
  private compiledGraph?: CompiledWorkflowGraphType<State>

  async run(input: Partial<State>, threadId: string, onStep?: WorkflowStepListenerType<State>): Promise<State> {
    if (!onStep) {
      return this.getGraph().invoke(input, buildRunConfig(threadId))
    }
    return this.runStreaming(input, threadId, onStep)
  }

  protected abstract buildGraph(): CompiledWorkflowGraphType<State>

  private getGraph(): CompiledWorkflowGraphType<State> {
    this.compiledGraph ??= this.buildGraph()
    return this.compiledGraph
  }

  // Com os dois modos o LangGraph entrega pares [modo, chunk]: 'updates' traz o que cada nó devolveu, 'values' o estado completo.
  private async runStreaming(input: Partial<State>, threadId: string, onStep: WorkflowStepListenerType<State>): Promise<State> {
    const graphStream = await this.getGraph().stream(input, { ...buildRunConfig(threadId), streamMode: ['updates', 'values'] })
    let finalState: State | undefined
    for await (const [streamMode, chunk] of graphStream as AsyncIterable<[string, unknown]>) {
      if (streamMode === 'values') {
        finalState = chunk as State
        continue
      }
      await emitSteps(chunk as Record<string, Partial<State>>, onStep)
    }
    return finalState as State
  }
}

function buildRunConfig(threadId: string): RunnableConfig {
  return { configurable: { thread_id: threadId } }
}

async function emitSteps<State>(updatesByNode: Record<string, Partial<State>>, onStep: WorkflowStepListenerType<State>): Promise<void> {
  for (const [nodeName, stateUpdate] of Object.entries(updatesByNode)) {
    await onStep({ nodeName, stateUpdate })
  }
}

import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type { AgentRuntimePort } from '../src/shared/agent-kit/application/ports/agent-runtime.port.js'
import { AgentContextComposerService } from '../src/shared/agent-kit/application/services/agent-context-composer.service.js'
import type { AgentExecutionTrackerService } from '../src/shared/agent-kit/application/services/agent-execution-tracker.service.js'
import type { AgentDefinitionType } from '../src/shared/agent-kit/domain/agent-definition.type.js'
import { AgentExecutionEntity } from '../src/shared/agent-kit/domain/agent-execution.entity.js'
import type { AgentExecutionMetricsType } from '../src/shared/agent-kit/domain/agent-execution-metrics.type.js'
import { ClaudeAgentSdkRuntime } from '../src/shared/agent-kit/infrastructure/claude-agent-sdk.runtime.js'

export enum EvalVariantEnum {
  BEFORE = 'before',
  AFTER = 'after',
}

export type EvalRunType<Output> = { output: Output; tools: string[]; metrics: AgentExecutionMetricsType; workspacePath: string }

type AgentType<Input, Output> = { execute(input: Input, context: { workspacePath: string }): Promise<{ output: Output }> }
type AgentConstructorType<Input, Output> = new (agentRuntime: AgentRuntimePort) => AgentType<Input, Output>

// Sem banco: o tracker só guarda em memória o que a avaliação precisa medir.
export function buildEvalRuntime() {
  const tools: string[] = []
  const metrics: AgentExecutionMetricsType[] = []
  const tracker = {
    start: async (props: Parameters<typeof AgentExecutionEntity.start>[0]) => AgentExecutionEntity.start(props),
    recordSession: async () => undefined,
    recordApiRetry: async () => undefined,
    recordToolRequest: async (_entity: AgentExecutionEntity, toolName: string, skillName?: string) => void tools.push(skillName ?? toolName),
    complete: async (_entity: AgentExecutionEntity, executionMetrics: AgentExecutionMetricsType) => void metrics.push(executionMetrics),
    fail: async () => undefined,
  }
  const agentRuntime = new ClaudeAgentSdkRuntime(
    tracker as unknown as AgentExecutionTrackerService,
    new AgentContextComposerService({ findManyByIds: async (knowledgeIds) => Promise.all(knowledgeIds.map((knowledgeId) => readKnowledge(knowledgeId))) }),
  )
  return { agentRuntime, tools, metrics }
}

export async function runAgent<Input, Output>(
  Agent: AgentConstructorType<Input, Output>,
  input: Input,
  workspacePath: string,
  mapDefinition: (definition: AgentDefinitionType<unknown>) => AgentDefinitionType<unknown> = (definition) => definition,
): Promise<EvalRunType<Output>> {
  const { agentRuntime, tools, metrics } = buildEvalRuntime()
  const variantRuntime = {
    run: (definition: AgentDefinitionType<unknown>, executionInput: Parameters<AgentRuntimePort['run']>[1]) =>
      agentRuntime.run(mapDefinition(definition), executionInput),
  } as unknown as AgentRuntimePort
  const { output } = await new Agent(variantRuntime).execute(input, { workspacePath })
  return { output, tools, metrics: metrics[0], workspacePath }
}

export async function createWorkspace(files: Record<string, string>): Promise<string> {
  const workspacePath = await mkdtemp(path.join(tmpdir(), 'nous-eval-'))
  for (const [fileName, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(workspacePath, fileName)), { recursive: true })
    await writeFile(path.join(workspacePath, fileName), content)
  }
  return workspacePath
}

export async function removeWorkspace(workspacePath: string): Promise<void> {
  await rm(workspacePath, { recursive: true, force: true })
}

export async function isCommandSuccessful(workspacePath: string, command: string, commandArguments: string[]): Promise<boolean> {
  try {
    await promisify(execFile)(command, commandArguments, { cwd: workspacePath })
    return true
  } catch {
    return false
  }
}

async function readKnowledge(knowledgeId: string) {
  const libraryPath = process.env.KNOWLEDGE_PATH ?? 'knowledge'
  const candidates = [`${libraryPath}/${knowledgeId}.md`, `${libraryPath}/${knowledgeId}/SKILL.md`]
  for (const candidate of candidates) {
    const content = await readFile(candidate, 'utf8').catch(() => undefined)
    if (content) return { id: knowledgeId, content: content.replace(/^---\n[\s\S]*?\n---\n/, '').trim() }
  }
  throw new Error(`knowledge ${knowledgeId} not found`)
}

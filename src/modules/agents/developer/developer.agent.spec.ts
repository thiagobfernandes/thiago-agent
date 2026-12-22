import type { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import type { AgentDefinitionType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { ExecutionTrackEnum } from '../supervisor/execution-track.enum.js'
import { HandoffOutcomeEnum } from '../technical-handoff.schema.js'
import { DeveloperAgent } from './developer.agent.js'
import type { DeveloperReportType } from './developer.types.js'

async function definitionFor(track: ExecutionTrackEnum) {
  const run = vi.fn(async (_definition: AgentDefinitionType<DeveloperReportType>) => ({ output: { summary: 'ok', changedFiles: [] } }))
  const agent = new DeveloperAgent({ run } as unknown as AgentRuntimePort)
  await agent.execute({
    request: 'pedido aprovado',
    executionPlan: { track, steps: [], summary: '', acceptanceCriteria: [], affectedPaths: [], blockingQuestions: [] },
    reviewIssues: [],
  })
  return run.mock.calls[0][0]
}

describe('DeveloperAgent task routing', () => {
  it('uses economical read-only research and excludes outbound messages from the parsed report', async () => {
    const definition = await definitionFor(ExecutionTrackEnum.RESEARCH)
    expect(definition.economyModel).toBe(true)
    expect(definition.allowedTools).toContain('WebSearch')
    expect(definition.allowedTools).not.toContain('Write')
    expect(definition.mcpServers?.map(({ server }) => server)).toEqual(['context7'])
    expect(definition.outputSchema?.parse({ summary: 'resposta', changedFiles: [], messages: [], attachments: [] })).toEqual({
      summary: 'resposta',
      changedFiles: [],
    })
  })

  it('validates as QA: runs commands and writes only the report and test files', async () => {
    const definition = await definitionFor(ExecutionTrackEnum.VALIDATION)
    expect(definition.allowedTools).toEqual(expect.arrayContaining(['Bash', 'Read', 'Write(./docs/validacao/**)', 'Write(./storage/validation/**)']))
    expect(definition.allowedTools).not.toContain('Write')
    expect(definition.skills).toEqual(['verification-before-completion', 'systematic-debugging'])
    expect(definition.systemPrompt).toContain('docs/validacao/')
    expect(definition.outputSchema?.parse({ summary: 'ok', changedFiles: [], messages: [], attachments: [] })).toEqual({ summary: 'ok', changedFiles: [] })
  })

  it('prepares a text delivery without any tools and keeps coding on the primary model', async () => {
    const delivery = await definitionFor(ExecutionTrackEnum.TEXT_DELIVERY)
    expect(delivery).toMatchObject({ economyModel: true, allowedTools: [], mcpServers: [], skills: [] })
    const development = await definitionFor(ExecutionTrackEnum.DEVELOPMENT)
    expect(development.economyModel).toBeFalsy()
    expect(development.allowedTools).toContain('Write')
  })
})

describe('DeveloperAgent prompt', () => {
  it('lists the Supervisor readings with location and whether they changed since the plan', async () => {
    const run = vi.fn(async (_definition: unknown, _input: { prompt: string }) => ({ output: { summary: 'ok', changedFiles: [] } }))
    await new DeveloperAgent({ run } as unknown as AgentRuntimePort).execute({
      request: 'pedido aprovado',
      executionPlan: { track: ExecutionTrackEnum.DEVELOPMENT, steps: [], summary: '', acceptanceCriteria: [], affectedPaths: [], blockingQuestions: [] },
      reviewIssues: [],
      supervisorReadings: [
        { path: 'src/a.ts', lines: '10-20', finding: 'getHealth devolve 200', changedSincePlan: false },
        { path: 'src/b.ts', finding: 'rota registrada', changedSincePlan: true },
        { path: 'src/c.ts', finding: 'sem conferência' },
      ],
    })
    const { prompt } = run.mock.calls[0][1]
    expect(prompt).toContain('src/a.ts:10-20 (sem mudança desde o plano): getHealth devolve 200')
    expect(prompt).toContain('src/b.ts (MUDOU desde o plano, releia): rota registrada')
    expect(prompt).toContain('src/c.ts (mudança não conferida): sem conferência')
  })
})

describe('DeveloperAgent handoff sections (RM-024)', () => {
  it('shows the typed supervisor answer and the reviewer question', async () => {
    const run = vi.fn(async (_definition: unknown, _input: { prompt: string }) => ({ output: { summary: 'ok', changedFiles: [] } }))
    await new DeveloperAgent({ run } as unknown as AgentRuntimePort).execute({
      request: 'pedido',
      executionPlan: { track: ExecutionTrackEnum.DEVELOPMENT, steps: [], summary: '', acceptanceCriteria: [], affectedPaths: [], blockingQuestions: [] },
      reviewIssues: [],
      supervisorAnswer: { question: 'B-tree ou GIN?', outcome: HandoffOutcomeEnum.DECISION, answer: 'Use B-tree.', evidence: ['src/a.ts:12'] },
      reviewerQuestion: { to: 'developer', reason: 'cache', question: 'Por que TTL 0?', evidence: [] },
    })
    const { prompt } = run.mock.calls[0][1]
    expect(prompt).toContain('Resposta do Supervisor à sua dúvida:\nDúvida: B-tree ou GIN?\nResultado: decision\nUse B-tree.')
    expect(prompt).toContain('Pergunta do Reviewer:\nMotivo: cache\nPor que TTL 0?')
  })
})

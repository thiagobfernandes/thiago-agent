import type { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { ExecutionTrackEnum } from '../supervisor/execution-track.enum.js'
import { ReviewerAgent } from './reviewer.agent.js'

describe('ReviewerAgent prompt (RM-023)', () => {
  it('shows the declared verification and the disputed points with evidence and alternative', async () => {
    const run = vi.fn(async (_definition: unknown, _input: { prompt: string }) => ({ output: { approved: true, issues: [] } }))
    await new ReviewerAgent({ run } as unknown as AgentRuntimePort).execute({
      request: 'GET /health',
      executionPlan: { track: ExecutionTrackEnum.DEVELOPMENT, steps: [], summary: '', acceptanceCriteria: [], affectedPaths: [], blockingQuestions: [] },
      developerSummary: 'fallback mantido',
      changedFiles: ['src/health.ts'],
      developerVerification: {
        criteria: [{ criterion: 'responde 200', status: 'met' }],
        commands: [{ command: 'npm test', result: 'passed', exitCode: 0 }],
        gaps: ['sem banco real'],
      },
      reviewResponses: [{ file: 'src/health.ts', issue: 'remover fallback', decision: 'disputed', evidence: 'teste quebra', alternative: 'expor estado' }],
    })
    const { prompt } = run.mock.calls[0][1]
    expect(prompt).toContain('- npm test: passed (código 0)')
    expect(prompt).toContain('- lacuna: sem banco real')
    expect(prompt).toContain('src/health.ts (disputed): remover fallback. Evidência: teste quebra. Alternativa: expor estado')
  })

  it('says when the Developer declared no verification', async () => {
    const run = vi.fn(async (_definition: unknown, _input: { prompt: string }) => ({ output: { approved: true, issues: [] } }))
    await new ReviewerAgent({ run } as unknown as AgentRuntimePort).execute({
      request: 'x',
      executionPlan: { track: ExecutionTrackEnum.DEVELOPMENT, steps: [], summary: '', acceptanceCriteria: [], affectedPaths: [], blockingQuestions: [] },
      developerSummary: 'feito',
      changedFiles: ['src/a.ts'],
    })
    expect(run.mock.calls[0][1].prompt).toContain('O Developer não declarou verificação.')
  })
})

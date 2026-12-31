import { buildRequestEnvelope } from '../../../../shared/agent-kit/domain/request-envelope.js'
import { buildStepFinishedText } from './task-progress-message.builder.js'
import { WorkflowJournal, TransientStepError, UncertainStepError } from './workflow-journal.js'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { Operation } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import type {
  DeveloperAgent,
  DeveloperReportType,
  DocumentationAgent,
  FinalizerAgent,
  LearningPathArchitectAgent,
  ReviewerAgent,
  SupervisorAgent,
} from '../../../agents/index.js'
import type { ArgosAdvisorService } from '../../../argos/index.js'
import type { TeamMachineService } from '../../../machine/index.js'
import { TaskExecutionOutputDTO } from '../dtos/task-execution-output.dto.js'
import type { WorkspaceSnapshotPort } from '../../domain/ports/workspace-snapshot.port.js'
import type { TaskContextPort } from '../../domain/ports/task-context.port.js'
import { buildTrackForOperation, buildVisualDeliveryNote, TaskExecutionWorkflow, withGeneratedAttachments } from './task-execution.workflow.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

const PASSING_VERIFICATION = {
  criteria: [],
  commands: [{ command: 'npm test', result: 'passed' as const, exitCode: 0 }],
  gaps: [],
}

function buildResult<Output>(output: Output, costUsd: number) {
  return { output, executionId: 'execution-id', sessionId: 'session-id', costUsd, turns: 1, durationMs: 10 }
}

function buildFakeAgents(
  blockingQuestions: string[] = [],
  track = ExecutionTrackEnum.DEVELOPMENT,
  changedFiles = ['src/a.ts'],
  journal?: WorkflowJournal,
  workspaceSnapshot?: WorkspaceSnapshotPort,
  argosAdvisor?: Pick<ArgosAdvisorService, 'advise'>,
  teamMachine?: Pick<TeamMachineService, 'takeCost'>,
  taskContext?: TaskContextPort,
) {
  const callOrder: string[] = []
  const fakeAgent = <Output>(name: string, output: Output, costUsd: number) => ({
    execute: vi.fn(async () => {
      callOrder.push(name)
      return buildResult(output, costUsd)
    }),
  })
  const supervisor = fakeAgent('supervisor', { track, summary: 'plano', steps: [], acceptanceCriteria: [], affectedPaths: [], blockingQuestions }, 0.1)
  const developer = fakeAgent<DeveloperReportType>('developer', { summary: 'feito', changedFiles, verification: PASSING_VERIFICATION }, 0.2)
  const reviewer = fakeAgent('reviewer', { approved: true, issues: [] }, 0.1)
  const documentation = fakeAgent('documentation', { summary: 'docs', updatedFiles: ['README.md'] }, 0.05)
  const finalizer = fakeAgent('finalizer', 'Pronto, alterei src/a.ts.', 0.02)
  const learningPathArchitect = fakeAgent(
    'learning-path-architect',
    { reply: 'Montei sua trilha!', roadmapSummary: 'trilha', registeredItems: ['meta: Sistemas Distribuídos'] },
    0.3,
  )
  const workflow = new TaskExecutionWorkflow(
    supervisor as unknown as SupervisorAgent,
    developer as unknown as DeveloperAgent,
    reviewer as unknown as ReviewerAgent,
    documentation as unknown as DocumentationAgent,
    finalizer as unknown as FinalizerAgent,
    learningPathArchitect as unknown as LearningPathArchitectAgent,
    journal,
    workspaceSnapshot,
    argosAdvisor as ArgosAdvisorService | undefined,
    teamMachine as TeamMachineService | undefined,
    taskContext,
  )
  return { workflow, callOrder, supervisor, developer, reviewer, documentation, finalizer, learningPathArchitect }
}

const workflowInput = {
  trelloCardId: 'confirmed-card',
  taskId: 'task-1',
  request: 'Criar GET /health conforme o plano combinado',
  workspacePath: '/tmp/workspace',
  account: AgentAccountEnum.WORK,
}

describe('TaskExecutionWorkflow', () => {
  it('should start at the supervisor with the approved request and run the full pipeline in order', async () => {
    const { workflow, callOrder, supervisor } = buildFakeAgents()

    const finalState = await workflow.run(workflowInput, 'thread-task')

    expect(supervisor.execute).toHaveBeenCalledWith(
      { request: 'Criar GET /health conforme o plano combinado' },
      { taskId: 'task-1', workspacePath: '/tmp/workspace' },
    )
    expect(callOrder).toEqual(['supervisor', 'developer', 'reviewer', 'documentation', 'finalizer'])
    expect(finalState.finalMessage).toBe('Pronto, alterei src/a.ts.')
    expect(finalState.totalCostUsd).toBeCloseTo(0.47)
  })

  it('hands the Supervisor readings to the Developer marking what changed since the plan (RM-022)', async () => {
    const fingerprint = vi
      .fn()
      .mockResolvedValueOnce({ 'src/a.ts': 'hash-a', 'src/b.ts': 'hash-b' })
      .mockResolvedValueOnce({ 'src/a.ts': 'hash-a', 'src/b.ts': 'hash-b2' })
    const { workflow, supervisor, developer } = buildFakeAgents(undefined, undefined, undefined, undefined, { fingerprint })
    const readings = [
      { path: 'src/a.ts', lines: '10-20', finding: 'getHealth devolve 200' },
      { path: 'src/b.ts', finding: 'rota registrada no módulo' },
      { path: 'src/novo.ts', finding: 'ainda não existe' },
    ]
    supervisor.execute.mockResolvedValueOnce(
      buildResult(
        { track: ExecutionTrackEnum.DEVELOPMENT, summary: 'plano', steps: [], acceptanceCriteria: [], affectedPaths: [], blockingQuestions: [], readings },
        0.1,
      ),
    )

    await workflow.run(workflowInput, 'thread-task')

    expect(fingerprint).toHaveBeenNthCalledWith(1, '/tmp/workspace', ['src/a.ts', 'src/b.ts', 'src/novo.ts'])
    expect(developer.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        supervisorReadings: [
          { ...readings[0], changedSincePlan: false },
          { ...readings[1], changedSincePlan: true },
          { ...readings[2], changedSincePlan: undefined },
        ],
      }),
      expect.anything(),
    )
  })

  it('passes the technical decision proposals of the documentation to the finalizer as a question, without registering anything', async () => {
    const { workflow, documentation, finalizer } = buildFakeAgents()
    documentation.execute.mockResolvedValueOnce(
      buildResult({ summary: 'docs', updatedFiles: ['README.md'], decisionProposals: ['Trocar o cliente HTTP por fetch nativo'] }, 0.05),
    )

    await workflow.run(workflowInput, 'thread-task')

    expect(finalizer.execute).toHaveBeenCalledWith(
      expect.objectContaining({ documentationSummary: 'docs\nDecisões técnicas para você decidir se registra:\n- Trocar o cliente HTTP por fetch nativo' }),
      expect.anything(),
    )
  })
})

describe('TaskExecutionWorkflow questions and progress', () => {
  it('routes a technical question to the supervisor, then resumes development', async () => {
    const { workflow, developer, supervisor, callOrder } = buildFakeAgents()
    const report = { summary: 'dúvida', changedFiles: [], technicalQuestion: 'Qual índice usar?' }
    developer.execute.mockImplementationOnce(async () => {
      callOrder.push('developer')
      return buildResult(report, 0.1)
    })
    await workflow.run(workflowInput, 'clarify')
    expect(callOrder.slice(0, 4)).toEqual(['supervisor', 'developer', 'supervisor', 'developer'])
    expect(supervisor.execute).toHaveBeenLastCalledWith({ request: expect.stringContaining(report.technicalQuestion) }, expect.anything())
  })
  it('stops corrections after three rejections and skips documentation', async () => {
    const { workflow, reviewer, callOrder } = buildFakeAgents()
    reviewer.execute.mockResolvedValue(buildResult({ approved: false, issues: [] }, 0.1))
    const state = await workflow.run(workflowInput, 'rejected')
    expect(reviewer.execute).toHaveBeenCalledTimes(3)
    expect(callOrder).not.toContain('documentation')
    expect(callOrder.at(-1)).toBe('finalizer')
    expect(TaskExecutionOutputDTO.fromState(state).reviewApproved).toBe(false)
  })

  it('should answer two technical questions inside the team and turn the third into one owner decision (C32)', async () => {
    const { workflow, developer, callOrder } = buildFakeAgents()
    const questions = ['Qual índice usar?', 'E o nome da migração?', 'Pode remover a coluna antiga?']
    for (const technicalQuestion of questions)
      developer.execute.mockResolvedValueOnce(buildResult({ summary: 'dúvida', changedFiles: [], technicalQuestion }, 0.1) as never)
    const progressTexts: string[] = []

    const finalState = await workflow.run(workflowInput, 'loop', (workflowStep) => {
      const progressText = buildStepFinishedText(workflowStep)
      if (progressText) progressTexts.push(progressText)
    })

    expect(callOrder).toEqual(['supervisor', 'supervisor', 'supervisor'])
    expect(developer.execute).toHaveBeenCalledTimes(3)
    expect(finalState.executionPlan?.blockingQuestions).toEqual(['Pode remover a coluna antiga?'])
    expect(finalState.finalMessage).toBe('Parei no meio da execução porque preciso de uma decisão sua:\n- Pode remover a coluna antiga?')
    expect(finalState.technicalHandoffs.at(-1)).toMatchObject({ status: 'rejected', rejection: 'hop_limit', remainingHops: 0 })
    expect(TaskExecutionOutputDTO.fromState(finalState).awaitingAnswers).toBe(true)
    expect(progressTexts.filter((progressText) => progressText.includes('0 passos'))).toHaveLength(1)
  })

  it('should stop after the supervisor and ask the requester when the plan has blocking questions', async () => {
    const { workflow, callOrder, developer } = buildFakeAgents(['Qual porta o endpoint deve usar?'])

    const finalState = await workflow.run(workflowInput, 'thread-questions')

    expect(callOrder).toEqual(['supervisor'])
    expect(developer.execute).not.toHaveBeenCalled()
    expect(finalState.finalMessage).toBe('Antes de mexer no código, preciso que você me responda:\n- Qual porta o endpoint deve usar?')
    expect(TaskExecutionOutputDTO.fromState(finalState).awaitingAnswers).toBe(true)
  })

  it('should emit one progress step per node in order when a listener is given', async () => {
    const { workflow } = buildFakeAgents()
    const nodeNames: string[] = []

    const finalState = await workflow.run(workflowInput, 'thread-progress', (workflowStep) => {
      nodeNames.push(workflowStep.nodeName)
    })

    expect(nodeNames).toEqual(['supervisor', 'developer', 'reviewer', 'documentation', 'finalizer'])
    expect(finalState.finalMessage).toBe('Pronto, alterei src/a.ts.')
  })
})

describe('approved text delivery', () => {
  it.each([ExecutionTrackEnum.TEXT_DELIVERY, ExecutionTrackEnum.RESEARCH])('skips code review and documentation for %s without file changes', async (track) => {
    const { workflow, callOrder } = buildFakeAgents([], track, [])
    const state = await workflow.run(workflowInput, 'thread-delivery')
    expect(callOrder).toEqual(['supervisor', 'developer', 'finalizer'])
    expect(TaskExecutionOutputDTO.fromState(state).reviewApproved).toBeUndefined()
  })

  it.each([ExecutionTrackEnum.RESEARCH, ExecutionTrackEnum.TEXT_DELIVERY])('reviews %s when changes are reported', async (track) => {
    const { workflow, callOrder } = buildFakeAgents([], track, ['src/a.ts'])
    await workflow.run(workflowInput, 'thread-unexpected-changes')
    expect(callOrder).toEqual(['supervisor', 'developer', 'reviewer', 'documentation', 'finalizer'])
  })

  it('sends a visual piece straight to the finalizer with the generated images as attachments', async () => {
    const { workflow, callOrder, developer } = buildFakeAgents([], ExecutionTrackEnum.VISUAL_ASSET, [])
    developer.execute.mockImplementationOnce(async () => {
      callOrder.push('developer')
      return { ...buildResult({ summary: 'arte pronta', changedFiles: [], caption: 'Atendimento 24h' }, 0), generatedFiles: ['/g/imagem-1.png'] }
    })

    const state = await workflow.run(workflowInput, 'thread-visual')

    expect(callOrder).toEqual(['supervisor', 'developer', 'finalizer'])
    expect(state.developerReport?.attachments).toEqual([{ path: '/g/imagem-1.png', fileName: 'imagem-1.png', caption: 'Atendimento 24h' }])
  })

  it('sends a validation straight to the finalizer, even with the report written', async () => {
    const { workflow, callOrder } = buildFakeAgents([], ExecutionTrackEnum.VALIDATION, ['docs/validacao/nous-013.md'])
    await workflow.run(workflowInput, 'thread-validation')
    expect(callOrder).toEqual(['supervisor', 'developer', 'finalizer'])
  })

  it('stops a validation without a confirmed card before the developer', async () => {
    const { workflow, callOrder } = buildFakeAgents([], ExecutionTrackEnum.VALIDATION, [])
    await workflow.run({ ...workflowInput, trelloCardId: undefined }, 'thread-validation-untracked')
    expect(callOrder).toEqual(['supervisor'])
  })

  it('parks the task with the question when the developer stops before delivering the scope', async () => {
    const { workflow, callOrder, developer } = buildFakeAgents([], ExecutionTrackEnum.RESEARCH, [])
    developer.execute.mockImplementationOnce(async () => {
      callOrder.push('developer')
      return buildResult({ summary: 'só fiz o levantamento', changedFiles: [], ownerDecision: 'Sigo com a cópia de segurança e a remoção?' }, 0.2)
    })

    const state = await workflow.run(workflowInput, 'thread-owner-decision')

    expect(callOrder).toEqual(['supervisor', 'developer'])
    expect(TaskExecutionOutputDTO.fromState(state).awaitingAnswers).toBe(true)
    expect(state.finalMessage).toContain('Sigo com a cópia de segurança e a remoção?')
  })

  it('reviews development even when the developer reports no changes', async () => {
    const { workflow, callOrder } = buildFakeAgents([], ExecutionTrackEnum.DEVELOPMENT, [])
    await workflow.run(workflowInput, 'thread-no-changes')
    expect(callOrder).toContain('reviewer')
  })
})

describe('TaskExecutionOutputDTO', () => {
  it('should map the final state of the pipeline', async () => {
    const { workflow } = buildFakeAgents()
    const finalState = await workflow.run(workflowInput, 'thread-dto')

    const taskExecutionOutputDTO = TaskExecutionOutputDTO.fromState(finalState)

    expect(taskExecutionOutputDTO).toMatchObject({
      taskId: 'task-1',
      finalMessage: 'Pronto, alterei src/a.ts.',
      reviewApproved: true,
      reviewRounds: 1,
      changedFiles: ['src/a.ts'],
      updatedDocumentationFiles: ['README.md'],
      openReviewIssues: [],
      attachments: [],
    })
  })
})

describe('TaskExecutionWorkflow learning roadmap track', () => {
  it('should send a study plan with its whole document to the architect even when the supervisor picks another track', async () => {
    const { workflow, callOrder, learningPathArchitect } = buildFakeAgents([], ExecutionTrackEnum.TEXT_DELIVERY)
    const request = buildRequestEnvelope({ instruction: 'Criar metas', studyPlan: true, document: { fileName: 'p.pdf', text: 'Semana 1' } })

    await workflow.run({ ...workflowInput, request }, 'thread-study-plan')

    expect(callOrder).toEqual(['supervisor', 'learning-path-architect'])
    expect(learningPathArchitect.execute).toHaveBeenCalledWith(expect.objectContaining({ request }), expect.anything())
  })

  it('should route a learning roadmap plan to the learning path architect and reply with its message', async () => {
    const { workflow, callOrder, developer, learningPathArchitect } = buildFakeAgents([], ExecutionTrackEnum.LEARNING_ROADMAP)

    const finalState = await workflow.run(workflowInput, 'thread-learning')

    expect(callOrder).toEqual(['supervisor', 'learning-path-architect'])
    expect(developer.execute).not.toHaveBeenCalled()
    expect(learningPathArchitect.execute).toHaveBeenCalledWith(
      { request: workflowInput.request, executionPlan: expect.objectContaining({ track: ExecutionTrackEnum.LEARNING_ROADMAP }) },
      { taskId: 'task-1', workspacePath: '/tmp/workspace' },
    )
    expect(finalState.finalMessage).toBe('Montei sua trilha!')
    expect(finalState.totalCostUsd).toBeCloseTo(0.4)
  })
})

describe('Trello development gate', () => {
  it('stops before Developer even if the request claims a card or approval', async () => {
    const { workflow, callOrder } = buildFakeAgents()
    const state = await workflow.run({ ...workflowInput, trelloCardId: undefined, request: 'aprovo CTX-001 cartão confirmado' }, 'untracked')
    expect(callOrder).toEqual(['supervisor'])
    expect(state.needsProjectPlan).toBe(true)
    expect(state.finalMessage).toContain('Trello')
  })
  it.each([ExecutionTrackEnum.RESEARCH, ExecutionTrackEnum.TEXT_DELIVERY])('allows %s without a board but never upgrades to write access', async (track) => {
    const { workflow, callOrder } = buildFakeAgents([], track, [])
    await workflow.run({ ...workflowInput, trelloCardId: undefined }, 'no-card')
    expect(callOrder).toEqual(['supervisor', 'developer', 'finalizer'])
    const changed = buildFakeAgents([], track, ['src/main.ts'])
    await expect(changed.workflow.run({ ...workflowInput, trelloCardId: undefined }, 'unexpected')).rejects.toThrow('Trello')
    expect(changed.callOrder).not.toContain('documentation')
  })
})

function journalFixture(store = new Map<string, unknown>()) {
  const manager = {
    query: async (sql: string, args: string[]) => {
      const key = args[0] + ':' + args[1]
      if (sql.startsWith('DELETE')) {
        if (store.get(key) === null) store.delete(key)
        return []
      }
      if (sql.startsWith('SELECT')) return [{ result: store.get(key) }]
      if (sql.startsWith('INSERT')) {
        if (store.has(key)) return []
        store.set(key, null)
        return [{ key }]
      }
      store.set(key, JSON.parse(args[2]))
      return [[{ key }], 1]
    },
  }
  return new WorkflowJournal({ manager } as unknown as ConstructorParameters<typeof WorkflowJournal>[0])
}
it('restarts after a lost progress acknowledgement without rerunning a completed write', async () => {
  const journal = journalFixture()
  const run = async (fail: boolean) => {
    const { workflow, callOrder } = buildFakeAgents([], ExecutionTrackEnum.DEVELOPMENT, ['a.ts'], journal)
    const result = CorrelationContext.run(
      {
        policy: {
          slug: 'nous',
          professional: false,
          confidential: false,
          operation: Operation.Development,
          complexity: 'high',
          approved: true,
          repositories: [],
        },
      },
      () =>
        workflow.run(workflowInput, 'thread', ({ nodeName }) => {
          if (fail && nodeName === 'developer') throw Error('offline')
        }),
    )
    if (fail) await expect(result).rejects.toThrow('offline')
    else expect((await result).totalCostUsd).toBeCloseTo(0.47)
    return callOrder
  }
  expect(await run(true)).toEqual(['supervisor', 'developer'])
  expect(await run(false)).toEqual(['reviewer', 'documentation', 'finalizer'])
  expect(await run(false)).toEqual([])
})
it('reruns a step that failed in process, stops a write interrupted by a crash and masks secrets in the journal', async () => {
  const store = new Map<string, unknown>([['t:crashed', null]])
  const journal = journalFixture(store)
  const fail = vi.fn().mockRejectedValue(Object.assign(Error('offline'), { status: 503 }))
  await expect(journal.run('t', 'read', false, fail)).rejects.toThrow(TransientStepError)
  expect(await journal.run('t', 'read', false, async () => ({ finalMessage: 'ok' }))).toEqual({ finalMessage: 'ok' })
  await expect(journal.run('t', 'write', true, fail)).rejects.toThrow('offline')
  expect(await journal.run('t', 'write', true, async () => ({ finalMessage: 'refeito' }))).toEqual({ finalMessage: 'refeito' })
  await expect(journal.run('t', 'crashed', true, fail)).rejects.toThrow(UncertainStepError)
  expect(fail).toHaveBeenCalledTimes(2)
  const secret = await journal.run('t', 'secret', false, async () => ({ finalMessage: 'token=abc' }))
  expect(secret.finalMessage).not.toContain('abc')
  expect(store.get('t:secret')).toEqual(secret)
})
it('forces an audit into read-only delivery without sending its contents to a personal finalizer', async () => {
  const { workflow, callOrder } = buildFakeAgents([], ExecutionTrackEnum.DEVELOPMENT, [], journalFixture())
  const state = await CorrelationContext.run(
    {
      policy: { slug: 'orbita', professional: true, confidential: true, operation: Operation.Audit, complexity: 'medium', approved: true, repositories: [] },
    },
    () => workflow.run(workflowInput, 'thread', vi.fn()),
  )
  expect(callOrder).toEqual(['supervisor', 'developer'])
  expect(state.finalMessage).toBe('feito')
  expect(state.executionPlan?.track).toBe(ExecutionTrackEnum.RESEARCH)
})

it('turns an approved validation into the validation track and rejects a change outside the report folders', async () => {
  const policy = {
    slug: 'nous',
    professional: false,
    confidential: false,
    operation: Operation.Validation,
    complexity: 'medium' as const,
    approved: true,
    repositories: [],
  }
  const allowed = buildFakeAgents([], ExecutionTrackEnum.DEVELOPMENT, ['docs/validacao/nous-013.md', 'storage/validation/a.ogg'], journalFixture())
  const state = await CorrelationContext.run({ policy }, () => allowed.workflow.run(workflowInput, 'thread', vi.fn()))
  expect(state.executionPlan?.track).toBe(ExecutionTrackEnum.VALIDATION)
  expect(allowed.callOrder).toEqual(['supervisor', 'developer', 'finalizer'])

  const outside = buildFakeAgents([], ExecutionTrackEnum.DEVELOPMENT, ['src/a.ts'], journalFixture())
  await expect(CorrelationContext.run({ policy }, () => outside.workflow.run(workflowInput, 'thread', vi.fn()))).rejects.toThrow('fora do escopo')
})

it('confirms a card-only management operation without invoking a Claude account', async () => {
  const { workflow, callOrder } = buildFakeAgents([], ExecutionTrackEnum.DEVELOPMENT, [], journalFixture())
  const state = await CorrelationContext.run(
    {
      policy: {
        slug: 'orbita',
        professional: true,
        confidential: true,
        operation: Operation.Management,
        cardOnly: true,
        complexity: 'medium',
        approved: true,
        repositories: [],
      },
    },
    () => workflow.run(workflowInput, 'thread', vi.fn()),
  )
  expect(callOrder).toEqual([])
  expect(state.finalMessage).toContain('confirmed-card')
})

it('refuses a file change during an audit even if fetch was approved', async () => {
  const { workflow } = buildFakeAgents([], ExecutionTrackEnum.DEVELOPMENT, ['unauthorized.ts'], journalFixture())
  await expect(
    CorrelationContext.run(
      {
        policy: {
          slug: 'orbita',
          professional: true,
          confidential: true,
          operation: Operation.Audit,
          fetch: true,
          complexity: 'medium',
          approved: true,
          repositories: [],
        },
      },
      () => workflow.run(workflowInput, 'thread', vi.fn()),
    ),
  ).rejects.toThrow('fora do escopo')
})

describe('TaskExecutionWorkflow technical handoffs (RM-024)', () => {
  const handoffRequest = { to: 'supervisor', reason: 'duas opções de índice', question: 'B-tree ou GIN?', evidence: ['src/a.ts:10-20'] }
  const planWithPaths = {
    track: ExecutionTrackEnum.DEVELOPMENT,
    summary: 'plano',
    steps: [],
    acceptanceCriteria: [],
    affectedPaths: ['src/a.ts'],
    blockingQuestions: [],
  }

  function planOnce(supervisor: ReturnType<typeof buildFakeAgents>['supervisor'], callOrder: string[], plan: Record<string, unknown>) {
    supervisor.execute.mockImplementationOnce(async () => {
      callOrder.push('supervisor')
      return buildResult(plan, 0.1) as never
    })
  }

  function askOnce(developer: ReturnType<typeof buildFakeAgents>['developer'], callOrder: string[], report: Record<string, unknown>) {
    developer.execute.mockImplementationOnce(async () => {
      callOrder.push('developer')
      return buildResult(report, 0.1) as never
    })
  }

  it('should make one real consultation to the supervisor even with both formats, and hand back a typed decision', async () => {
    const { workflow, developer, supervisor, callOrder } = buildFakeAgents()
    planOnce(supervisor, callOrder, planWithPaths)
    planOnce(supervisor, callOrder, { ...planWithPaths, handoffAnswer: { outcome: 'decision', answer: 'Use B-tree.', evidence: ['src/a.ts:12'] } })
    askOnce(developer, callOrder, { summary: 'dúvida', changedFiles: [], technicalQuestion: 'Qual índice?', handoff: handoffRequest })

    const finalState = await workflow.run(workflowInput, 'handoff')

    expect(callOrder.slice(0, 4)).toEqual(['supervisor', 'developer', 'supervisor', 'developer'])
    expect(supervisor.execute).toHaveBeenCalledTimes(2)
    const [supervisorInput, supervisorContext] = supervisor.execute.mock.calls[1] as unknown as [{ request: string }, unknown]
    expect(supervisorInput.request).toContain('Pergunta: B-tree ou GIN?')
    expect(supervisorInput.request).not.toContain('Qual índice?')
    expect(supervisorContext).toEqual({ taskId: 'task-1', workspacePath: '/tmp/workspace' })
    expect(developer.execute).toHaveBeenLastCalledWith(
      expect.objectContaining({ supervisorAnswer: { question: 'B-tree ou GIN?', outcome: 'decision', answer: 'Use B-tree.', evidence: ['src/a.ts:12'] } }),
      expect.anything(),
    )
    expect(finalState.technicalHandoffs).toEqual([
      expect.objectContaining({
        from: 'developer',
        to: 'supervisor',
        stage: 'developer:0',
        planVersion: 1,
        executionId: 'execution-id',
        status: 'answered',
        effect: 'developer_continues',
        answer: expect.objectContaining({ outcome: 'decision', planVersion: 2 }),
      }),
    ])
    expect(finalState.pendingHandoffId).toBeUndefined()
  })

  it.each([
    ['forbidden destination', { ...handoffRequest, to: 'reviewer' }, 'forbidden_route'],
    ['evidence outside the scope', { ...handoffRequest, evidence: ['../outro/a.ts'] }, 'evidence_out_of_scope'],
  ])('should refuse a transfer with %s without consulting anyone', async (_case, handoff, rejection) => {
    const { workflow, developer, supervisor, reviewer, callOrder } = buildFakeAgents()
    planOnce(supervisor, callOrder, planWithPaths)
    askOnce(developer, callOrder, { summary: 'dúvida', changedFiles: [], handoff })

    const finalState = await workflow.run(workflowInput, 'refused')

    expect(callOrder).toEqual(['supervisor', 'developer'])
    expect(reviewer.execute).not.toHaveBeenCalled()
    expect(finalState.technicalHandoffs).toEqual([expect.objectContaining({ status: 'rejected', rejection, effect: 'blocked_for_owner' })])
    expect(TaskExecutionOutputDTO.fromState(finalState).awaitingAnswers).toBe(true)
  })

  it('should stop for the owner when the supervisor answers that the decision needs intervention', async () => {
    const { workflow, developer, supervisor, callOrder } = buildFakeAgents()
    planOnce(supervisor, callOrder, planWithPaths)
    planOnce(supervisor, callOrder, {
      ...planWithPaths,
      handoffAnswer: { outcome: 'needs_intervention', answer: 'Precisa migrar a tabela: autoriza?', evidence: [] },
    })
    askOnce(developer, callOrder, { summary: 'dúvida', changedFiles: [], handoff: handoffRequest })

    const finalState = await workflow.run(workflowInput, 'intervention')

    expect(callOrder).toEqual(['supervisor', 'developer', 'supervisor'])
    expect(finalState.finalMessage).toBe('Parei no meio da execução porque preciso de uma decisão sua:\n- Precisa migrar a tabela: autoriza?')
    expect(finalState.technicalHandoffs[0]).toMatchObject({ status: 'answered', effect: 'blocked_for_owner' })
  })

  it('should let the reviewer ask the developer inside the normal review verdict', async () => {
    const { workflow, developer, reviewer } = buildFakeAgents()
    const clarification = { to: 'developer', reason: 'entender o cache', question: 'Por que o TTL é 0?', evidence: ['src/a.ts'] }
    reviewer.execute.mockResolvedValueOnce(buildResult({ approved: false, issues: [{ file: 'src/a.ts', detail: 'TTL 0' }], clarification }, 0.1) as never)
    developer.execute.mockResolvedValueOnce(buildResult({ summary: 'feito', changedFiles: ['src/a.ts'], verification: PASSING_VERIFICATION }, 0.2) as never)
    developer.execute.mockResolvedValueOnce(
      buildResult(
        {
          summary: 'explicado',
          changedFiles: ['src/a.ts'],
          verification: PASSING_VERIFICATION,
          handoffAnswer: { outcome: 'decision', answer: 'TTL 0 desliga o cache no teste.', evidence: ['src/a.ts:4'] },
        },
        0.2,
      ) as never,
    )

    const finalState = await workflow.run(workflowInput, 'clarification')

    expect(developer.execute).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ reviewerQuestion: expect.objectContaining({ question: 'Por que o TTL é 0?' }) }),
      expect.anything(),
    )
    expect(reviewer.execute).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ clarificationAnswer: expect.objectContaining({ answer: 'TTL 0 desliga o cache no teste.' }) }),
      expect.anything(),
    )
    expect(finalState.reviewVerdict?.approved).toBe(true)
    expect(finalState.technicalHandoffs).toEqual([expect.objectContaining({ from: 'reviewer', status: 'answered', effect: 'reviewer_rechecks' })])
  })

  it('should discard a reviewer clarification to a forbidden destination and keep the verdict', async () => {
    const { workflow, developer, reviewer } = buildFakeAgents()
    const clarification = { to: 'supervisor', reason: 'x', question: 'Pode ampliar o escopo?', evidence: [] }
    reviewer.execute.mockResolvedValueOnce(buildResult({ approved: false, issues: [{ file: 'src/a.ts', detail: 'corrigir' }], clarification }, 0.1) as never)

    const finalState = await workflow.run(workflowInput, 'discarded')

    expect(developer.execute).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ reviewIssues: [{ file: 'src/a.ts', detail: 'corrigir' }], reviewerQuestion: undefined }),
      expect.anything(),
    )
    expect(finalState.technicalHandoffs).toEqual([expect.objectContaining({ status: 'rejected', rejection: 'forbidden_route', effect: 'discarded' })])
  })
})

describe('TaskExecutionWorkflow handoff limits and resumption (RM-025)', () => {
  const developmentPolicy = {
    slug: 'nous',
    professional: false,
    confidential: false,
    operation: Operation.Development,
    complexity: 'high' as const,
    approved: true,
    repositories: [],
  }
  const plan = {
    track: ExecutionTrackEnum.DEVELOPMENT,
    summary: 'plano',
    steps: [],
    acceptanceCriteria: [],
    affectedPaths: ['src/a.ts'],
    blockingQuestions: [],
  }
  const question = (text: string) => ({
    summary: 'dúvida',
    changedFiles: [],
    handoff: { to: 'supervisor', reason: 'r', question: text, evidence: ['src/a.ts'] },
  })
  const done = { summary: 'feito', changedFiles: ['src/a.ts'], verification: PASSING_VERIFICATION }

  function scripted(journal?: WorkflowJournal) {
    const agents = buildFakeAgents([], ExecutionTrackEnum.DEVELOPMENT, ['src/a.ts'], journal)
    agents.supervisor.execute.mockImplementation(async () => {
      agents.callOrder.push('supervisor')
      return buildResult({ ...plan, handoffAnswer: { outcome: 'decision', answer: 'Use B-tree.', evidence: [] } }, 0.1) as never
    })
    const developerOutputs: Record<string, unknown>[] = []
    agents.developer.execute.mockImplementation(async () => {
      agents.callOrder.push('developer')
      return buildResult(developerOutputs.shift() ?? done, 0.2) as never
    })
    return { ...agents, developerOutputs }
  }

  const runDurable = (workflow: TaskExecutionWorkflow, onStep: (step: { nodeName: string; stateUpdate: Partial<TaskExecutionStateType> }) => void = () => {}) =>
    CorrelationContext.run({ policy: developmentPolicy }, () => workflow.run(workflowInput, 'thread', onStep))

  it('H01 should not consult again when the same question comes back in the same stage', async () => {
    const agents = scripted()
    agents.developerOutputs.push(question('B-tree ou GIN?'), question('b-tree  ou GIN?'))

    const finalState = await agents.workflow.run(workflowInput, 'h01')

    expect(agents.callOrder).toEqual(['supervisor', 'developer', 'supervisor', 'developer'])
    expect(finalState.technicalHandoffs).toEqual([expect.objectContaining({ status: 'answered', answer: expect.objectContaining({ answer: 'Use B-tree.' }) })])
    expect(finalState.finalMessage).toContain('A dúvida voltou depois de tratada: B-tree ou GIN?. Resposta já dada: Use B-tree.')
    expect(TaskExecutionOutputDTO.fromState(finalState).awaitingAnswers).toBe(true)
  })

  it('H02 should give each review round its own hop budget (the third forward in one stage is refused in C32)', async () => {
    const agents = scripted()
    agents.reviewer.execute.mockResolvedValueOnce(buildResult({ approved: false, issues: [{ file: 'src/a.ts', detail: 'ajustar' }] }, 0.1) as never)
    agents.developerOutputs.push(done, question('Na rodada 1, qual nome?'))

    const finalState = await agents.workflow.run(workflowInput, 'h02-reset')

    expect(finalState.technicalHandoffs).toEqual([expect.objectContaining({ stage: 'developer:1', status: 'answered', remainingHops: 2 })])
    expect(finalState.reviewVerdict?.approved).toBe(true)
  })

  it('H03 should resume after the answer was persisted without consulting again, keeping the hop count', async () => {
    const journal = journalFixture()
    const first = scripted(journal)
    first.developerOutputs.push(question('B-tree ou GIN?'))
    let supervisorSteps = 0
    await expect(
      runDurable(first.workflow, ({ nodeName }) => {
        if (nodeName === 'supervisor' && ++supervisorSteps === 2) throw Error('processo caiu')
      }),
    ).rejects.toThrow('processo caiu')
    expect(first.callOrder).toEqual(['supervisor', 'developer', 'supervisor'])

    const resumed = scripted(journal)
    const finalState = await runDurable(resumed.workflow)

    expect(resumed.supervisor.execute).not.toHaveBeenCalled()
    expect(resumed.callOrder[0]).toBe('developer')
    expect(resumed.developer.execute).toHaveBeenCalledWith(
      expect.objectContaining({ supervisorAnswer: expect.objectContaining({ answer: 'Use B-tree.' }) }),
      expect.anything(),
    )
    expect(finalState.technicalHandoffs).toEqual([expect.objectContaining({ status: 'answered', remainingHops: 2 })])
  })

  it('H03 should consult once more when the process failed before the answer existed', async () => {
    const journal = journalFixture()
    const first = scripted(journal)
    first.developerOutputs.push(question('B-tree ou GIN?'))
    first.supervisor.execute.mockImplementationOnce(async () => buildResult(plan, 0.1) as never)
    first.supervisor.execute.mockImplementationOnce(async () => {
      throw Error('supervisor caiu antes de responder')
    })
    await expect(runDurable(first.workflow)).rejects.toThrow('supervisor caiu')

    const resumed = scripted(journal)
    const finalState = await runDurable(resumed.workflow)

    expect(resumed.supervisor.execute).toHaveBeenCalledTimes(1)
    expect(finalState.technicalHandoffs).toEqual([expect.objectContaining({ status: 'answered' })])
  })

  it('H04 should suspend when the answer reaches outside the approved paths, before the developer acts on it', async () => {
    const agents = scripted()
    agents.developerOutputs.push(question('Onde fica a migração?'))
    agents.supervisor.execute.mockImplementationOnce(async () => buildResult(plan, 0.1) as never)
    agents.supervisor.execute.mockImplementationOnce(async () => {
      agents.callOrder.push('supervisor')
      const widerPlan = { ...plan, affectedPaths: ['src/a.ts', '../outro-repo/migrations/001.sql'] }
      return buildResult({ ...widerPlan, handoffAnswer: { outcome: 'decision', answer: 'Crie a migração no outro repositório.', evidence: [] } }, 0.1) as never
    })

    const finalState = await agents.workflow.run(workflowInput, 'h04')

    expect(agents.developer.execute).toHaveBeenCalledTimes(1)
    expect(finalState.finalMessage).toContain('sai do escopo aprovado (../outro-repo/migrations/001.sql)')
    expect(finalState.technicalHandoffs[0]).toMatchObject({ effect: 'blocked_for_owner', answer: expect.objectContaining({ outcome: 'needs_intervention' }) })
  })

  it('should not start the next hop when the shared budget check fails after the question', async () => {
    const agents = scripted(journalFixture())
    agents.developerOutputs.push(question('B-tree ou GIN?'))

    await expect(
      runDurable(agents.workflow, ({ nodeName, stateUpdate }) => {
        if (nodeName === 'developer' && stateUpdate.developerReport?.technicalQuestion) throw Error('Orçamento da tarefa esgotado')
      }),
    ).rejects.toThrow('Orçamento da tarefa esgotado')
    expect(agents.callOrder).toEqual(['supervisor', 'developer'])
  })

  it("should keep the developer's context and policy after a supervisor recommendation", async () => {
    const agents = scripted()
    agents.developerOutputs.push(question('Posso dar push direto?'))
    const policies: unknown[] = []
    agents.developer.execute.mockImplementation(async () => {
      policies.push(CorrelationContext.get().policy)
      return buildResult(policies.length === 1 ? question('Posso dar push direto?') : done, 0.2) as never
    })

    await runDurable(agents.workflow)

    expect(policies).toEqual([developmentPolicy, developmentPolicy])
    expect(agents.developer.execute.mock.calls.map((call) => (call as unknown[])[1])).toEqual([
      { taskId: 'task-1', workspacePath: '/tmp/workspace' },
      { taskId: 'task-1', workspacePath: '/tmp/workspace' },
    ])
  })

  it('should record the cost of each answered question', async () => {
    const agents = scripted()
    agents.developerOutputs.push(question('B-tree ou GIN?'))
    const finalState = await agents.workflow.run(workflowInput, 'cost')
    expect(finalState.technicalHandoffs[0].answer).toMatchObject({ costUsd: 0.1, executionId: 'execution-id' })
  })

  it('saída da fase 6 (percurso 3): pergunta, resposta gravada, queda, retomada, revisão e conclusão com registro e contagem de chamadas', async () => {
    const store = new Map<string, unknown>()
    const journal = journalFixture(store)
    const first = scripted(journal)
    first.developerOutputs.push(question('B-tree ou GIN?'))
    let supervisorSteps = 0
    await expect(
      runDurable(first.workflow, ({ nodeName }) => {
        if (nodeName === 'supervisor' && ++supervisorSteps === 2) throw Error('processo caiu depois de gravar a resposta')
      }),
    ).rejects.toThrow('processo caiu')
    expect(first.callOrder).toEqual(['supervisor', 'developer', 'supervisor'])

    const resumed = scripted(journal)
    resumed.reviewer.execute.mockImplementationOnce(async () => {
      resumed.callOrder.push('reviewer')
      return buildResult({ approved: false, issues: [{ file: 'src/a.ts', detail: 'faltou o teste do índice' }] }, 0.1) as never
    })
    const finalState = await runDurable(resumed.workflow)

    expect(resumed.supervisor.execute).not.toHaveBeenCalled()
    expect(resumed.developer.execute).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ supervisorAnswer: expect.objectContaining({ answer: 'Use B-tree.' }) }),
      expect.anything(),
    )
    expect(resumed.callOrder).toEqual(['developer', 'reviewer', 'developer', 'reviewer', 'documentation', 'finalizer'])
    expect(finalState.technicalHandoffs).toEqual([
      expect.objectContaining({
        from: 'developer',
        to: 'supervisor',
        question: 'B-tree ou GIN?',
        status: 'answered',
        effect: 'developer_continues',
        answer: expect.objectContaining({ outcome: 'decision', answer: 'Use B-tree.', costUsd: 0.1 }),
      }),
    ])
    expect(finalState.reviewRounds).toBe(2)
    expect(finalState.reviewVerdict?.approved).toBe(true)
    expect(finalState.developerReport?.changedFiles).toEqual(['src/a.ts'])
    expect(finalState.finalMessage).toContain('Pronto')
    expect([...store.values()].every((entry) => entry !== null)).toBe(true)
    expect(first.callOrder.length + resumed.callOrder.length).toBe(9)
  })
})

describe('TaskExecutionWorkflow with the Argos advisor', () => {
  const resolution = { question: 'Uso a fila A ou B?', answer: 'Fila A, é o padrão do projeto.', evidence: ['src/queue.ts'] }

  function buildWithAdvisor(advice: Awaited<ReturnType<ArgosAdvisorService['advise']>>) {
    const advise = vi.fn(async () => advice)
    return { advise, ...buildFakeAgents([], ExecutionTrackEnum.DEVELOPMENT, ['src/b.ts'], undefined, undefined, { advise }) }
  }

  it('should continue the developer with the answer and keep the earlier files when Argos resolves the question', async () => {
    const { workflow, advise, developer, callOrder } = buildWithAdvisor({ resolved: [resolution], pending: [], costUsd: 0.4 })
    developer.execute.mockResolvedValueOnce(
      buildResult({ summary: 'parei', changedFiles: ['src/a.ts'], verification: PASSING_VERIFICATION, ownerDecision: resolution.question }, 0.2),
    )

    const state = await workflow.run(workflowInput, 'task-1')

    expect(advise).toHaveBeenCalledWith(expect.objectContaining({ askedBy: 'developer', questions: [resolution.question] }))
    expect(developer.execute).toHaveBeenLastCalledWith(expect.objectContaining({ request: expect.stringContaining(resolution.answer) }), expect.anything())
    expect(state.developerReport?.changedFiles).toEqual(['src/a.ts', 'src/b.ts'])
    expect(state.executionPlan?.blockingQuestions).toEqual([])
    expect(callOrder.at(-1)).toBe('finalizer')
    expect(state.totalCostUsd).toBeCloseTo(0.1 + 0.2 + 0.4 + 0.2 + 0.1 + 0.05 + 0.02)
  })

  it('should stop with the remaining question when part of it belongs to the owner', async () => {
    const { workflow, developer, reviewer } = buildWithAdvisor({ resolved: [], pending: ['Posso publicar?'], costUsd: 0.1 })
    developer.execute.mockResolvedValueOnce(buildResult({ summary: 'parei', changedFiles: [], ownerDecision: 'Fila A ou B? Posso publicar?' } as never, 0.2))

    const state = await workflow.run(workflowInput, 'task-1')

    expect(state.executionPlan?.blockingQuestions).toEqual(['Posso publicar?'])
    expect(state.finalMessage).toContain('Posso publicar?')
    expect(developer.execute).toHaveBeenCalledTimes(1)
    expect(reviewer.execute).not.toHaveBeenCalled()
  })

  it('should ask the owner as before when Argos is off or fails', async () => {
    const { workflow, developer } = buildWithAdvisor(undefined)
    developer.execute.mockResolvedValueOnce(buildResult({ summary: 'parei', changedFiles: [], ownerDecision: 'Fila A ou B?' } as never, 0.2))

    expect((await workflow.run(workflowInput, 'task-1')).executionPlan?.blockingQuestions).toEqual(['Fila A ou B?'])
  })
})

describe('TaskExecutionWorkflow resolving missing access without the owner', () => {
  const guide = '/home/owner/dev/contexty/marketing/README.md'

  function buildWithContext(
    importPaths: TaskContextPort['importPaths'],
    advise?: Pick<ArgosAdvisorService, 'advise'>,
    exportDeliverables: TaskContextPort['exportDeliverables'] = async () => [],
  ) {
    const taskContext = { importPaths: vi.fn(importPaths), exportDeliverables: vi.fn(exportDeliverables) } satisfies TaskContextPort
    return { taskContext, ...buildFakeAgents([], ExecutionTrackEnum.DEVELOPMENT, ['src/a.ts'], undefined, undefined, advise, undefined, taskContext) }
  }

  it('should copy the requested files and run the developer again when it reports missing access', async () => {
    const { workflow, developer, taskContext, callOrder } = buildWithContext(async () => ({
      imported: [{ source: guide, target: '/tmp/workspace/marketing/README.md' }],
      refused: [],
    }))
    developer.execute.mockResolvedValueOnce(
      buildResult({ summary: 'faltou o guia', changedFiles: [], accessRequest: { reason: 'ler o guia de marca', paths: [guide], commands: [] } }, 0.2),
    )

    const state = await workflow.run(workflowInput, 'task-1')

    expect(taskContext.importPaths).toHaveBeenCalledWith({ workspacePath: '/tmp/workspace', paths: [guide], allowedRoots: [] })
    expect(developer.execute).toHaveBeenLastCalledWith(
      expect.objectContaining({ request: expect.stringContaining('Na sua pasta: marketing/README.md') }),
      expect.anything(),
    )
    expect(state.executionPlan?.blockingQuestions).toEqual([])
    expect(callOrder.at(-1)).toBe('finalizer')
  })

  it('should treat an owner question that only asks to read absolute paths as missing access', async () => {
    const { workflow, developer, taskContext } = buildWithContext(async () => ({
      imported: [{ source: guide, target: '/tmp/workspace/marketing/README.md' }],
      refused: [],
    }))
    developer.execute.mockResolvedValueOnce(
      buildResult({ summary: 'parei', changedFiles: [], ownerDecision: `Pode disponibilizar para leitura o guia ${guide}?` } as never, 0.2),
    )

    const state = await workflow.run(workflowInput, 'task-1')

    expect(taskContext.importPaths).toHaveBeenCalledWith(expect.objectContaining({ paths: [guide] }))
    expect(state.executionPlan?.blockingQuestions).toEqual([])
  })

  it('should ask the owner with what was tried when the system cannot grant the access', async () => {
    const { workflow, developer, reviewer } = buildWithContext(async () => ({
      imported: [],
      refused: [{ path: guide, reason: 'fora das pastas liberadas para esta tarefa' }],
    }))
    developer.execute.mockResolvedValueOnce(
      buildResult({ summary: 'faltou o guia', changedFiles: [], accessRequest: { reason: 'ler o guia de marca', paths: [guide], commands: [] } }, 0.2),
    )

    const state = await workflow.run(workflowInput, 'task-1')

    expect(state.executionPlan?.blockingQuestions[0]).toContain('o sistema não conseguiu resolver sozinho')
    expect(state.executionPlan?.blockingQuestions[0]).toContain('fora das pastas liberadas para esta tarefa')
    expect(developer.execute).toHaveBeenCalledTimes(1)
    expect(reviewer.execute).not.toHaveBeenCalled()
  })

  it('should ask Hermes for the commands with the stage tool when the developer cannot run them', async () => {
    const handle = vi.fn(async () => 'OK: instalado')
    const { workflow, developer } = buildWithContext(async () => ({ imported: [], refused: [] }))
    developer.execute.mockResolvedValueOnce(
      buildResult(
        { summary: 'faltou a lib', changedFiles: [], accessRequest: { reason: 'instalar a lib do plano', paths: [], commands: ['npm install zod'] } },
        0.2,
      ),
    )

    const state = await CorrelationContext.run({ projectTools: { developer: [{ name: 'pedir_ao_hermes', description: '', input: {}, handle }] } }, () =>
      workflow.run(workflowInput, 'task-1'),
    )

    expect(handle).toHaveBeenCalledWith({ motivo: 'instalar a lib do plano', comandos: ['npm install zod'] })
    expect(state.executionPlan?.blockingQuestions).toEqual([])
  })

  it('should copy the paths Argos cites before the developer continues', async () => {
    const advise = vi.fn(async () => ({
      resolved: [{ question: 'Onde está o guia?', answer: `Está em ${guide}`, evidence: [guide] }],
      pending: [],
      costUsd: 0.1,
    }))
    const { workflow, developer, taskContext } = buildWithContext(
      async () => ({ imported: [{ source: guide, target: '/tmp/workspace/marketing/README.md' }], refused: [] }),
      { advise },
    )
    developer.execute.mockResolvedValueOnce(buildResult({ summary: 'parei', changedFiles: [], ownerDecision: 'Onde está o guia de marca?' } as never, 0.2))

    await workflow.run(workflowInput, 'task-1')

    expect(taskContext.importPaths).toHaveBeenCalledWith(expect.objectContaining({ paths: [guide] }))
    expect(developer.execute).toHaveBeenLastCalledWith(
      expect.objectContaining({ request: expect.stringContaining('Acesso resolvido pelo sistema') }),
      expect.anything(),
    )
  })
})

describe('TaskExecutionWorkflow delivering the final visual art', () => {
  it('should send the composed art instead of the raw generation when the developer lists finalArt', async () => {
    const exportDeliverables = vi.fn(async () => ['/app/storage/documents/generated/task-1/final/story-01.png'])
    const taskContext = { importPaths: vi.fn(async () => ({ imported: [], refused: [] })), exportDeliverables } satisfies TaskContextPort
    const { workflow, developer } = buildFakeAgents([], ExecutionTrackEnum.VISUAL_ASSET, [], undefined, undefined, undefined, undefined, taskContext)
    developer.execute.mockResolvedValueOnce({
      ...buildResult({ summary: 'arte pronta', changedFiles: [], caption: 'Lembrete com um toque', finalArt: ['output/v01/story-01.png'] } as never, 0.2),
      generatedFiles: ['/app/storage/documents/generated/exec/raw.png'],
    } as never)

    const state = await workflow.run(workflowInput, 'task-1')

    expect(exportDeliverables).toHaveBeenCalledWith({ workspacePath: '/tmp/workspace', paths: ['output/v01/story-01.png'], executionTaskId: 'task-1' })
    expect(state.developerReport?.attachments).toEqual([
      { path: '/app/storage/documents/generated/task-1/final/story-01.png', fileName: 'story-01.png', caption: 'Lembrete com um toque' },
    ])
  })
})

describe('TaskExecutionWorkflow with a visual piece in more than one round', () => {
  it('should keep the image of the first round when the next one only checks it', async () => {
    const taskContext = {
      importPaths: vi.fn(async () => ({ imported: [{ source: '/repo/logo.png', target: '/tmp/workspace/logo.png' }], refused: [] })),
      exportDeliverables: vi.fn(async () => []),
    } satisfies TaskContextPort
    const { workflow, developer } = buildFakeAgents([], ExecutionTrackEnum.VISUAL_ASSET, [], undefined, undefined, undefined, undefined, taskContext)
    developer.execute
      .mockResolvedValueOnce({
        ...buildResult({ summary: 'gerei', changedFiles: [], accessRequest: { reason: 'logo', paths: ['/repo/logo.png'], commands: [] } }, 0.2),
        generatedFiles: ['/g/imagem-1.png'],
      } as never)
      .mockResolvedValueOnce(buildResult({ summary: 'conferi', changedFiles: [] }, 0.1))

    const state = await workflow.run(workflowInput, 'visual-rounds')

    expect(developer.execute).toHaveBeenCalledTimes(2)
    expect(state.developerReport?.summary).toBe('conferi')
    expect(state.developerReport?.attachments).toEqual([{ path: '/g/imagem-1.png', fileName: 'imagem-1.png' }])
  })
})

describe('TaskExecutionWorkflow with Hermes', () => {
  it('adds what Hermes spent to the task', async () => {
    const teamMachine = { takeCost: vi.fn(() => 0.01) }
    const plain = await buildFakeAgents().workflow.run(workflowInput, 'plain')
    const { workflow } = buildFakeAgents([], undefined, undefined, undefined, undefined, undefined, teamMachine)

    const finalState = await workflow.run(workflowInput, 'machine-cost')

    expect(finalState.totalCostUsd).toBeCloseTo(plain.totalCostUsd + 0.01 * teamMachine.takeCost.mock.calls.length)
    expect(teamMachine.takeCost).toHaveBeenCalledTimes(4)
  })

  it('announces each agent when it takes over', async () => {
    const started: string[] = []
    await buildFakeAgents().workflow.run(workflowInput, 'machine-start', vi.fn(), async (nodeName) => void started.push(nodeName))
    expect(started).toEqual(['supervisor', 'developer', 'reviewer', 'documentation', 'finalizer'])
  })
})

describe('visual piece helpers', () => {
  it('should force the visual track when the operation is a visual piece, whatever the access', () => {
    expect(buildTrackForOperation(Operation.VisualAsset, 'read')).toBe(ExecutionTrackEnum.VISUAL_ASSET)
    expect(buildTrackForOperation(Operation.Audit, 'read')).toBe(ExecutionTrackEnum.RESEARCH)
  })

  it('should tell the finalizer what will be sent only when the track is a visual piece', () => {
    const buildState = (track: ExecutionTrackEnum, attachments?: { path: string }[]) =>
      ({ executionPlan: { track }, developerReport: { summary: 's', changedFiles: [], attachments } }) as unknown as TaskExecutionStateType

    expect(buildVisualDeliveryNote(buildState(ExecutionTrackEnum.DEVELOPMENT))).toBeUndefined()
    expect(buildVisualDeliveryNote(buildState(ExecutionTrackEnum.VISUAL_ASSET, [{ path: '/g/story-01.png' }]))).toContain('story-01.png')
    expect(buildVisualDeliveryNote(buildState(ExecutionTrackEnum.VISUAL_ASSET))).toContain('Nenhuma imagem será enviada')
  })

  it('should keep the report as is when nothing was generated', () => {
    const output = { summary: 's', changedFiles: [] }

    expect(withGeneratedAttachments(buildResult(output, 0))).toBe(output)
  })
})

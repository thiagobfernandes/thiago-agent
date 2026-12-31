import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import type { DeveloperAttachmentType, DeveloperMessageType } from '../../../agents/index.js'
import { CardPendingError, ExecutionCanceledError } from '../../../project-management/index.js'
import type { AtlasService, ProjectExecutionService } from '../../../project-management/index.js'
import { TaskOriginEnum, TaskStatusEnum } from '../../../tasks/index.js'
import type { CompleteTaskUseCase, FailTaskUseCase, FindTaskByIdUseCase, StartTaskUseCase, TaskOutputDTO } from '../../../tasks/index.js'
import type { TaskNotifierPort } from '../../domain/ports/task-notifier.port.js'
import type { TaskExecutionStateType } from '../workflows/task-execution.state.js'
import { TaskExecutionWorkflow as RealTaskExecutionWorkflow } from '../workflows/task-execution.workflow.js'
import type { TaskExecutionWorkflow } from '../workflows/task-execution.workflow.js'
import type { TaskWorkspacePort } from '../../domain/ports/task-workspace.port.js'
import { ExecuteTaskUseCase } from './execute-task.use-case.js'
import { AgentUsageLimitError } from '../../../../shared/agent-kit/domain/agent-usage-limit.error.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { TaskFailureActionEnum } from '../../domain/enums/task-failure-action.enum.js'
import { TaskFailureKindEnum } from '../../domain/enums/task-failure-kind.enum.js'
import { MAX_AUTOMATIC_RETRIES } from '../builders/task-failure-message.builder.js'
import { TaskRetryScheduledError } from '../errors/task-retry-scheduled.error.js'
import type { TaskFailureLogService } from '../services/task-failure-log.service.js'
import type { WorkflowJournal } from '../workflows/workflow-journal.js'

const FINAL_MESSAGE = 'Pronto, o PDF está saindo aí.'

const firstAttachment: DeveloperAttachmentType = { path: '/tmp/docs/primeiro.pdf', fileName: 'primeiro.pdf', caption: 'O primeiro' }
const secondAttachment: DeveloperAttachmentType = { path: '/tmp/docs/segundo.pdf', fileName: 'segundo.pdf' }

const INTRODUCTION_TEXT =
  'E aí! Aqui é o James, o assistente do Thiago no WhatsApp 🤖 Ele pediu pra eu me apresentar: eu tiro dúvida sobre arquivos e código, toco tarefas no PC dele e mando PDF e outros arquivos por aqui. Ah, e ele mandou perguntar: o Papai Noel já pediu autorização pra pousar o trenó nessa pista aí na tua cabeça? 🛷✈️😂'
const firstMessage: DeveloperMessageType = { recipientPhone: '351912345678', text: INTRODUCTION_TEXT }
const secondMessage: DeveloperMessageType = { recipientPhone: '554494449621', text: 'Segundo recado' }

function buildTaskOutputDTO(): TaskOutputDTO {
  return {
    id: 'task-1',
    request: 'Gerar o PDF e me mandar no WhatsApp',
    origin: TaskOriginEnum.WHATSAPP,
    status: TaskStatusEnum.RUNNING,
    requesterId: '5511999999999@s.whatsapp.net',
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

function buildFinalState(attachments?: DeveloperAttachmentType[], messages?: DeveloperMessageType[]): TaskExecutionStateType {
  return {
    taskId: 'task-1',
    trelloCardId: undefined,
    needsProjectPlan: false,
    request: 'Gerar o PDF e me mandar no WhatsApp',
    workspacePath: '/tmp/workspace',
    account: AgentAccountEnum.PERSONAL,
    executionPlan: { track: ExecutionTrackEnum.DEVELOPMENT, summary: 'plano', steps: [], acceptanceCriteria: [], affectedPaths: [], blockingQuestions: [] },
    developerReport: { summary: 'feito', changedFiles: [], attachments, messages },
    questionRounds: 0,
    reviewVerdict: { approved: true, issues: [] },
    reviewRounds: 1,
    reviewRoundLimit: undefined,
    documentationReport: undefined,
    learningRoadmapReport: undefined,
    readingSnapshot: undefined,
    supervisorReadings: undefined,
    planVersion: 1,
    technicalHandoffs: [],
    pendingHandoffId: undefined,
    advisorAnswers: [],
    advisorRounds: 0,
    accessGrants: [],
    accessRounds: 0,
    readablePaths: undefined,
    finalMessage: FINAL_MESSAGE,
    totalCostUsd: 0.5,
  }
}

function buildExecuteTaskUseCase(
  attachments?: DeveloperAttachmentType[],
  messages?: DeveloperMessageType[],
  projects?: ProjectExecutionService,
  atlas?: AtlasService,
  taskWorkspace?: TaskWorkspacePort,
) {
  const callOrder: string[] = []
  const taskNotifier = {
    notify: vi.fn(async ({ text }: { text: string }) => {
      callOrder.push(`text:${text}`)
    }),
    notifyDocument: vi.fn(async ({ fileName }: { fileName: string }) => {
      callOrder.push(`document:${fileName}`)
    }),
    notifyMessage: vi.fn(async ({ recipientPhone }: { recipientPhone: string }) => {
      callOrder.push(`message:${recipientPhone}`)
    }),
  } satisfies TaskNotifierPort
  const taskExecutionWorkflow = { run: vi.fn(async () => buildFinalState(attachments, messages)) }
  const startTaskUseCase = { execute: vi.fn(async () => buildTaskOutputDTO()) }
  const completeTaskUseCase = { execute: vi.fn(async () => buildTaskOutputDTO()) }
  const failTaskUseCase = { execute: vi.fn(async () => buildTaskOutputDTO()) }
  const executeTaskUseCase = new ExecuteTaskUseCase(
    taskExecutionWorkflow as unknown as TaskExecutionWorkflow,
    startTaskUseCase as unknown as StartTaskUseCase,
    completeTaskUseCase as unknown as CompleteTaskUseCase,
    failTaskUseCase as unknown as FailTaskUseCase,
    taskNotifier,
    projects,
    undefined,
    atlas,
    undefined,
    undefined,
    undefined,
    taskWorkspace,
  )
  return { executeTaskUseCase, taskNotifier, callOrder, startTaskUseCase, taskExecutionWorkflow, failTaskUseCase }
}

const executeTaskDTO = { taskId: 'task-1', workspacePath: '/tmp/workspace' }

describe('ExecuteTaskUseCase', () => {
  it('should send the attachments in order after the final message when the developer returns attachments', async () => {
    const { executeTaskUseCase, taskNotifier, callOrder } = buildExecuteTaskUseCase([firstAttachment, secondAttachment])

    await executeTaskUseCase.execute(executeTaskDTO)

    expect(callOrder).toEqual([`text:${FINAL_MESSAGE}`, 'document:primeiro.pdf', 'document:segundo.pdf'])
    expect(taskNotifier.notifyDocument).toHaveBeenNthCalledWith(1, {
      taskId: 'task-1',
      origin: TaskOriginEnum.WHATSAPP,
      requesterId: '5511999999999@s.whatsapp.net',
      filePath: '/tmp/docs/primeiro.pdf',
      fileName: 'primeiro.pdf',
      caption: 'O primeiro',
      recipientPhone: undefined,
    })
  })

  it('should pass the recipient phone with the original requester when the attachment has a recipient', async () => {
    const { executeTaskUseCase, taskNotifier } = buildExecuteTaskUseCase([{ ...firstAttachment, recipientPhone: '554494449621' }])

    await executeTaskUseCase.execute(executeTaskDTO)

    expect(taskNotifier.notifyDocument).toHaveBeenCalledWith(
      expect.objectContaining({ requesterId: '5511999999999@s.whatsapp.net', fileName: 'primeiro.pdf', recipientPhone: '554494449621' }),
    )
  })

  it('should send the next attachments and resolve when one attachment fails', async () => {
    const { executeTaskUseCase, taskNotifier } = buildExecuteTaskUseCase([firstAttachment, secondAttachment])
    taskNotifier.notifyDocument.mockRejectedValueOnce(new Error('whatsapp unavailable'))

    const taskExecutionOutputDTO = await executeTaskUseCase.execute(executeTaskDTO)

    expect(taskNotifier.notifyDocument).toHaveBeenCalledTimes(2)
    expect(taskNotifier.notifyDocument).toHaveBeenLastCalledWith(expect.objectContaining({ fileName: 'segundo.pdf' }))
    expect(taskExecutionOutputDTO.finalMessage).toBe(FINAL_MESSAGE)
  })

  it('should not send documents when the developer returns no attachments', async () => {
    const { executeTaskUseCase, taskNotifier } = buildExecuteTaskUseCase()

    const taskExecutionOutputDTO = await executeTaskUseCase.execute(executeTaskDTO)

    expect(taskNotifier.notify).toHaveBeenCalledWith(expect.objectContaining({ text: FINAL_MESSAGE }))
    expect(taskNotifier.notifyDocument).not.toHaveBeenCalled()
    expect(taskExecutionOutputDTO.attachments).toEqual([])
  })

  it('should send the messages in order after the final message and before the attachments', async () => {
    const { executeTaskUseCase, callOrder } = buildExecuteTaskUseCase([firstAttachment], [firstMessage, secondMessage])

    await executeTaskUseCase.execute(executeTaskDTO)

    expect(callOrder).toEqual([`text:${FINAL_MESSAGE}`, 'message:351912345678', 'message:554494449621', 'document:primeiro.pdf'])
  })

  it('should pass the requester, origin, recipient phone and the exact text when the developer returns a message', async () => {
    const { executeTaskUseCase, taskNotifier } = buildExecuteTaskUseCase(undefined, [firstMessage])

    const taskExecutionOutputDTO = await executeTaskUseCase.execute(executeTaskDTO)

    expect(taskNotifier.notifyMessage).toHaveBeenCalledWith({
      taskId: 'task-1',
      origin: TaskOriginEnum.WHATSAPP,
      requesterId: '5511999999999@s.whatsapp.net',
      recipientPhone: '351912345678',
      text: INTRODUCTION_TEXT,
    })
    expect(taskExecutionOutputDTO.messages).toEqual([firstMessage])
  })

  it('should send the next messages and the attachments and resolve when one message fails', async () => {
    const { executeTaskUseCase, taskNotifier } = buildExecuteTaskUseCase([firstAttachment], [firstMessage, secondMessage])
    taskNotifier.notifyMessage.mockRejectedValueOnce(new Error('whatsapp unavailable'))

    const taskExecutionOutputDTO = await executeTaskUseCase.execute(executeTaskDTO)

    expect(taskNotifier.notifyMessage).toHaveBeenCalledTimes(2)
    expect(taskNotifier.notifyMessage).toHaveBeenLastCalledWith(expect.objectContaining({ recipientPhone: '554494449621' }))
    expect(taskNotifier.notifyDocument).toHaveBeenCalledTimes(1)
    expect(taskExecutionOutputDTO.finalMessage).toBe(FINAL_MESSAGE)
  })

  it('should not send messages when the developer returns no messages', async () => {
    const { executeTaskUseCase, taskNotifier } = buildExecuteTaskUseCase()

    const taskExecutionOutputDTO = await executeTaskUseCase.execute(executeTaskDTO)

    expect(taskNotifier.notifyMessage).not.toHaveBeenCalled()
    expect(taskExecutionOutputDTO.messages).toEqual([])
  })
})

it('keeps a task queued when Trello cannot confirm the card', async () => {
  const projects = { confirmCard: vi.fn().mockRejectedValue(new CardPendingError()) }
  const { executeTaskUseCase, startTaskUseCase, taskExecutionWorkflow, failTaskUseCase } = buildExecuteTaskUseCase(
    undefined,
    undefined,
    projects as unknown as ProjectExecutionService,
  )
  await expect(executeTaskUseCase.execute(executeTaskDTO)).rejects.toThrow(CardPendingError)
  expect(startTaskUseCase.execute).not.toHaveBeenCalled()
  expect(taskExecutionWorkflow.run).not.toHaveBeenCalled()
  expect(failTaskUseCase.execute).not.toHaveBeenCalled()
})
it.each([TaskOriginEnum.API, TaskOriginEnum.WHATSAPP])('sends untracked %s development to Atlas for approval', async (origin) => {
  const atlas = { proposeDevelopment: vi.fn().mockResolvedValue('Aguardando aprovação') }
  const { executeTaskUseCase, startTaskUseCase, taskExecutionWorkflow } = buildExecuteTaskUseCase(
    undefined,
    undefined,
    undefined,
    atlas as unknown as AtlasService,
  )
  const request = 'Implementar autenticação no Contexty'
  startTaskUseCase.execute.mockResolvedValue(Object.assign(buildTaskOutputDTO(), { origin, request }))
  taskExecutionWorkflow.run.mockResolvedValue({ ...buildFinalState(), needsProjectPlan: true, developerReport: undefined, reviewVerdict: undefined })
  expect((await executeTaskUseCase.execute(executeTaskDTO)).finalMessage).toBe('Aguardando aprovação')
  expect(atlas.proposeDevelopment).toHaveBeenCalledWith(request, 'task-1', executeTaskDTO.workspacePath)
})

it('should announce the verified task code after the job actually starts', async () => {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'CTX-042', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(),
  }
  const { executeTaskUseCase, startTaskUseCase, taskNotifier } = buildExecuteTaskUseCase(undefined, undefined, projects as unknown as ProjectExecutionService)
  await executeTaskUseCase.execute(executeTaskDTO)

  expect(projects.confirmCard).toHaveBeenCalledBefore(startTaskUseCase.execute)
  expect(startTaskUseCase.execute).toHaveBeenCalledBefore(taskNotifier.notify)
  expect(taskNotifier.notify).toHaveBeenNthCalledWith(1, expect.objectContaining({ text: expect.stringContaining('[CTX-042] 🚀 Cartão confirmado') }))
  expect(taskNotifier.notify).toHaveBeenLastCalledWith(
    expect.objectContaining({ text: '[CTX-042] ' + FINAL_MESSAGE + '\n\nVersão completa: *detalhes CTX-042*' }),
  )
})

it('should notify only the new steps when a project task resumes after the card is confirmed', async () => {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'ORB-001', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(async ({ stage }: { stage: string }) => stage !== 'planned'),
    checkTokens: vi.fn(),
    validateNotCanceled: vi.fn(),
  }
  const { taskNotifier, taskExecutionWorkflow, startTaskUseCase, completeTaskUseCase, failTaskUseCase } = {
    ...buildExecuteTaskUseCase(undefined, undefined, projects as unknown as ProjectExecutionService),
    completeTaskUseCase: { execute: vi.fn(async () => buildTaskOutputDTO()) },
  }
  taskExecutionWorkflow.run.mockImplementation(async (...args: unknown[]) => {
    const onStep = args[2] as (step: { nodeName: string; stateUpdate: Partial<TaskExecutionStateType> }) => Promise<void>
    const finalState = buildFinalState()
    await onStep({ nodeName: 'supervisor', stateUpdate: { executionPlan: finalState.executionPlan } })
    await onStep({ nodeName: 'reviewer', stateUpdate: { reviewVerdict: { approved: true, issues: [] }, reviewRounds: 1 } })
    return finalState
  })
  const findTask = { execute: vi.fn(async () => buildTaskOutputDTO()) }
  const executeTaskUseCase = new ExecuteTaskUseCase(
    taskExecutionWorkflow as unknown as TaskExecutionWorkflow,
    startTaskUseCase as unknown as StartTaskUseCase,
    completeTaskUseCase as unknown as CompleteTaskUseCase,
    failTaskUseCase as unknown as FailTaskUseCase,
    taskNotifier,
    projects as unknown as ProjectExecutionService,
    undefined,
    undefined,
    findTask as unknown as FindTaskByIdUseCase,
  )

  await executeTaskUseCase.execute(executeTaskDTO)

  const texts = taskNotifier.notify.mock.calls.map(([notification]) => notification.text)
  expect(texts.some((text) => text.includes('*Supervisor* terminou'))).toBe(false)
  expect(texts).toContain('[ORB-001] ✅ 🔍 *Reviewer* terminou: aprovado.')
})

it('should stop before the next step when the owner canceled during the execution, without retrying or repeating the finished step (RM-014)', async () => {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'ORB-007', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(async () => true),
    checkTokens: vi.fn(),
    validateNotCanceled: vi.fn().mockResolvedValueOnce(undefined).mockRejectedValue(new ExecutionCanceledError('ORB-007')),
    finishCancellation: vi.fn(),
  }
  const { taskNotifier, taskExecutionWorkflow, startTaskUseCase, failTaskUseCase } = buildExecuteTaskUseCase(
    undefined,
    undefined,
    projects as unknown as ProjectExecutionService,
  )
  const nodesRun: string[] = []
  taskExecutionWorkflow.run.mockImplementation(async (...args: unknown[]) => {
    const onStep = args[2] as (step: { nodeName: string; stateUpdate: Partial<TaskExecutionStateType> }) => Promise<void>
    const finalState = buildFinalState()
    const steps: [string, Partial<TaskExecutionStateType>][] = [
      ['supervisor', { executionPlan: finalState.executionPlan }],
      ['developer', { developerReport: finalState.developerReport }],
      ['reviewer', { reviewVerdict: { approved: true, issues: [] }, reviewRounds: 1 }],
    ]
    for (const [nodeName, stateUpdate] of steps) {
      nodesRun.push(nodeName)
      await onStep({ nodeName, stateUpdate })
    }
    return finalState
  })

  const output = await executeTaskUseCase(projects, { taskNotifier, taskExecutionWorkflow, startTaskUseCase, failTaskUseCase }).execute(executeTaskDTO)

  expect(nodesRun).toEqual(['supervisor', 'developer'])
  expect(projects.finishCancellation).toHaveBeenCalledOnce()
  expect(failTaskUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({ failureReason: 'Cancelada pelo proprietário' }))
  expect(projects.record).not.toHaveBeenCalledWith(expect.objectContaining({ stage: 'failed' }))
  expect(output.finalMessage).toContain('ORB-007 parou, como você pediu')
  const texts = taskNotifier.notify.mock.calls.map(([notification]) => notification.text)
  expect(texts.at(-1)).toContain('nada foi desfeito')
})

it('C32 two internal technical questions and then a decision that depends on the owner: no new plan notice, one clear block notice (RM-015)', async () => {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'ORB-009', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(async () => true),
    checkTokens: vi.fn(),
    validateNotCanceled: vi.fn(),
  }
  const { taskNotifier, taskExecutionWorkflow, startTaskUseCase, failTaskUseCase } = buildExecuteTaskUseCase(
    undefined,
    undefined,
    projects as unknown as ProjectExecutionService,
  )
  const decisionMessage = 'Parei no meio da execução porque preciso de uma decisão sua:\n- Pode remover a coluna antiga?'
  taskExecutionWorkflow.run.mockImplementation(async (...args: unknown[]) => {
    const onStep = args[2] as (step: { nodeName: string; stateUpdate: Partial<TaskExecutionStateType> }) => Promise<void>
    const plan = buildFinalState().executionPlan!
    const question = (technicalQuestion: string) => ({ summary: 'dúvida', changedFiles: [], technicalQuestion })
    const steps: [string, Partial<TaskExecutionStateType>][] = [
      ['supervisor', { executionPlan: plan, questionRounds: 0 }],
      ['developer', { developerReport: question('Qual índice usar?') }],
      ['supervisor', { executionPlan: plan, questionRounds: 1 }],
      ['developer', { developerReport: question('E o nome da migração?') }],
      ['supervisor', { executionPlan: plan, questionRounds: 2 }],
      [
        'developer',
        {
          developerReport: question('Pode remover a coluna antiga?'),
          executionPlan: { ...plan, blockingQuestions: ['Pode remover a coluna antiga?'] },
          finalMessage: decisionMessage,
        },
      ],
    ]
    for (const [nodeName, stateUpdate] of steps) await onStep({ nodeName, stateUpdate })
    return { ...buildFinalState(), executionPlan: { ...plan, blockingQuestions: ['Pode remover a coluna antiga?'] }, finalMessage: decisionMessage }
  })

  await executeTaskUseCase(projects, { taskNotifier, taskExecutionWorkflow, startTaskUseCase, failTaskUseCase }).execute(executeTaskDTO)

  const texts = taskNotifier.notify.mock.calls.map(([notification]) => notification.text)
  expect(texts.filter((text) => text.includes('*Supervisor* terminou'))).toHaveLength(1)
  expect(texts.filter((text) => text.includes('preciso de uma decisão sua'))).toEqual(['[ORB-009] ' + decisionMessage])
  expect(texts).toHaveLength(2)
  expect(projects.record).toHaveBeenCalledWith(expect.objectContaining({ stage: 'blocked', blockingQuestionsCount: 1 }))
  expect(projects.record.mock.calls.flat().filter((step) => (step as { stage?: string }).stage === 'blocked')).toHaveLength(1)
  expect(projects.record).not.toHaveBeenCalledWith(expect.objectContaining({ stage: 'failed' }))
  expect(failTaskUseCase.execute).not.toHaveBeenCalled()
})

it('should not start a queued execution whose task was canceled, and should not retry it (RM-014)', async () => {
  const projects = { confirmCard: vi.fn().mockRejectedValue(new ExecutionCanceledError('ORB-008')), finishCancellation: vi.fn(), record: vi.fn() }
  const { taskNotifier, taskExecutionWorkflow, startTaskUseCase, failTaskUseCase } = buildExecuteTaskUseCase(
    undefined,
    undefined,
    projects as unknown as ProjectExecutionService,
  )
  const queuedTask = Object.assign(buildTaskOutputDTO(), { status: TaskStatusEnum.QUEUED })
  const findTask = { execute: vi.fn(async () => queuedTask) }
  const useCase = new ExecuteTaskUseCase(
    taskExecutionWorkflow as unknown as TaskExecutionWorkflow,
    startTaskUseCase as unknown as StartTaskUseCase,
    { execute: vi.fn() } as unknown as CompleteTaskUseCase,
    failTaskUseCase as unknown as FailTaskUseCase,
    taskNotifier,
    projects as unknown as ProjectExecutionService,
    undefined,
    undefined,
    findTask as unknown as FindTaskByIdUseCase,
  )

  const output = await useCase.execute(executeTaskDTO)

  expect(startTaskUseCase.execute).not.toHaveBeenCalled()
  expect(taskExecutionWorkflow.run).not.toHaveBeenCalled()
  expect(projects.record).not.toHaveBeenCalled()
  expect(failTaskUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({ failureReason: 'Cancelada pelo proprietário' }))
  expect(output.finalMessage).toContain('ORB-008 parou')
})

function executeTaskUseCase(
  projects: unknown,
  collaborators: Pick<ReturnType<typeof buildExecuteTaskUseCase>, 'taskNotifier' | 'taskExecutionWorkflow' | 'startTaskUseCase' | 'failTaskUseCase'>,
): ExecuteTaskUseCase {
  return new ExecuteTaskUseCase(
    collaborators.taskExecutionWorkflow as unknown as TaskExecutionWorkflow,
    collaborators.startTaskUseCase as unknown as StartTaskUseCase,
    { execute: vi.fn(async () => buildTaskOutputDTO()) } as unknown as CompleteTaskUseCase,
    collaborators.failTaskUseCase as unknown as FailTaskUseCase,
    collaborators.taskNotifier,
    projects as ProjectExecutionService,
    undefined,
    undefined,
    { execute: vi.fn(async () => buildTaskOutputDTO()) } as unknown as FindTaskByIdUseCase,
  )
}

it('should pause instead of failing and warn once with the resume time when the model hits the usage limit', async () => {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'NOUS-002', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(async () => true),
    checkTokens: vi.fn(),
    validateNotCanceled: vi.fn(),
  }
  const { taskNotifier, taskExecutionWorkflow, startTaskUseCase, failTaskUseCase } = buildExecuteTaskUseCase(
    undefined,
    undefined,
    projects as unknown as ProjectExecutionService,
  )
  const completeTaskUseCase = { execute: vi.fn(async () => buildTaskOutputDTO()) }
  taskExecutionWorkflow.run.mockRejectedValue(new AgentUsageLimitError(new Date('2026-12-21T20:00:00Z')))
  const findTask = { execute: vi.fn(async () => buildTaskOutputDTO()) }
  const executeTaskUseCase = new ExecuteTaskUseCase(
    taskExecutionWorkflow as unknown as TaskExecutionWorkflow,
    startTaskUseCase as unknown as StartTaskUseCase,
    completeTaskUseCase as unknown as CompleteTaskUseCase,
    failTaskUseCase as unknown as FailTaskUseCase,
    taskNotifier,
    projects as unknown as ProjectExecutionService,
    undefined,
    undefined,
    findTask as unknown as FindTaskByIdUseCase,
  )
  vi.useFakeTimers({ now: new Date('2026-12-21T17:00:00Z'), toFake: ['Date'] })

  await expect(executeTaskUseCase.execute(executeTaskDTO)).rejects.toBeInstanceOf(AgentUsageLimitError)
  await expect(executeTaskUseCase.execute({ ...executeTaskDTO, pausedForUsageLimit: true })).rejects.toBeInstanceOf(AgentUsageLimitError)
  vi.useRealTimers()

  expect(failTaskUseCase.execute).not.toHaveBeenCalled()
  expect(projects.record).not.toHaveBeenCalledWith(expect.objectContaining({ stage: 'failed' }))
  const texts = taskNotifier.notify.mock.calls.map(([notification]) => notification.text)
  expect(texts.filter((text) => text.includes('limite de uso'))).toEqual([
    '[NOUS-002] Bati no limite de uso do modelo no meio da tarefa. Ela ficou pausada, sem perder o que já foi feito, e eu retomo sozinho de onde parou às 17:01 do dia 21/12.',
  ])
})

function buildRecoveryScenario(failureLogOverrides: Partial<Record<'countAutomaticRetries' | 'countByKind' | 'countAll', number>> = {}) {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'NOUS-003', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(async () => true),
    checkTokens: vi.fn(),
    validateNotCanceled: vi.fn(),
  }
  const { taskNotifier, taskExecutionWorkflow, startTaskUseCase, failTaskUseCase } = buildExecuteTaskUseCase(
    undefined,
    undefined,
    projects as unknown as ProjectExecutionService,
  )
  const completeTaskUseCase = { execute: vi.fn(async () => buildTaskOutputDTO()) }
  const findTask = { execute: vi.fn(async () => buildTaskOutputDTO()) }
  const journal = { releaseUnfinished: vi.fn(), reopenReview: vi.fn() }
  const failureLog = {
    record: vi.fn(),
    resolveAll: vi.fn(),
    countAutomaticRetries: vi.fn(async () => failureLogOverrides.countAutomaticRetries ?? 0),
    countByKind: vi.fn(async () => failureLogOverrides.countByKind ?? 0),
    countAll: vi.fn(async () => failureLogOverrides.countAll ?? 0),
  }
  const executeTaskUseCase = new ExecuteTaskUseCase(
    taskExecutionWorkflow as unknown as TaskExecutionWorkflow,
    startTaskUseCase as unknown as StartTaskUseCase,
    completeTaskUseCase as unknown as CompleteTaskUseCase,
    failTaskUseCase as unknown as FailTaskUseCase,
    taskNotifier,
    projects as unknown as ProjectExecutionService,
    undefined,
    undefined,
    findTask as unknown as FindTaskByIdUseCase,
    journal as unknown as WorkflowJournal,
    failureLog as unknown as TaskFailureLogService,
  )
  const texts = () => taskNotifier.notify.mock.calls.map(([notification]) => notification.text)
  return { executeTaskUseCase, taskExecutionWorkflow, failTaskUseCase, projects, journal, failureLog, texts }
}

const invalidOutputError = new DomainException('run-agent-developer', 'invalid structured output', 'result: required', ExceptionStatusEnum.INTERNAL)

it('should schedule an automatic retry without failing the task when an agent returns an invalid output', async () => {
  const { executeTaskUseCase, taskExecutionWorkflow, failTaskUseCase, projects, failureLog, texts } = buildRecoveryScenario()
  taskExecutionWorkflow.run.mockRejectedValue(invalidOutputError)

  const error = await executeTaskUseCase.execute(executeTaskDTO).catch((caught: unknown) => caught)

  expect(error).toBeInstanceOf(TaskRetryScheduledError)
  expect((error as TaskRetryScheduledError).delayMs).toBe(60_000)
  expect(failTaskUseCase.execute).not.toHaveBeenCalled()
  expect(projects.record).not.toHaveBeenCalledWith(expect.objectContaining({ stage: 'failed' }))
  expect(failureLog.record).toHaveBeenCalledWith(
    expect.objectContaining({ kind: TaskFailureKindEnum.INVALID_OUTPUT, action: TaskFailureActionEnum.AUTO_RETRY }),
  )
  expect(texts().at(-1)).toContain('tentativa 1 de 2')
})

it('should block the task and tell the owner how to resume after the automatic retries run out', async () => {
  const { executeTaskUseCase, taskExecutionWorkflow, failTaskUseCase, projects, failureLog, texts } = buildRecoveryScenario({
    countAutomaticRetries: MAX_AUTOMATIC_RETRIES,
    countAll: 2,
  })
  taskExecutionWorkflow.run.mockRejectedValue(invalidOutputError)

  await expect(executeTaskUseCase.execute(executeTaskDTO)).rejects.toBe(invalidOutputError)

  expect(failTaskUseCase.execute).toHaveBeenCalled()
  expect(failureLog.record).toHaveBeenCalledWith(expect.objectContaining({ action: TaskFailureActionEnum.AWAITING_OWNER }))
  expect(projects.record).toHaveBeenCalledWith(expect.objectContaining({ stage: 'failed', attempt: 2 }))
  expect(texts().at(-1)).toContain('manda "retoma NOUS-003"')
})

it('should not retry on its own a failure of scope or configuration', async () => {
  const { executeTaskUseCase, taskExecutionWorkflow, failureLog } = buildRecoveryScenario()
  taskExecutionWorkflow.run.mockRejectedValue(new Error('Execução fora do escopo aprovado'))

  await expect(executeTaskUseCase.execute(executeTaskDTO)).rejects.toThrow('fora do escopo')

  expect(failureLog.record).toHaveBeenCalledWith(
    expect.objectContaining({ kind: TaskFailureKindEnum.CONFIGURATION, action: TaskFailureActionEnum.AWAITING_OWNER }),
  )
})

it('should release unfinished steps, reopen the review and grant new review rounds when the owner resumes', async () => {
  const { executeTaskUseCase, taskExecutionWorkflow, journal, texts } = buildRecoveryScenario({ countByKind: 1 })

  await executeTaskUseCase.execute({ ...executeTaskDTO, resumeRequested: true, reopenReview: true })

  expect(journal.releaseUnfinished).toHaveBeenCalledWith('task-1')
  expect(journal.reopenReview).toHaveBeenCalledWith('task-1')
  expect(taskExecutionWorkflow.run).toHaveBeenCalledWith(expect.objectContaining({ reviewRoundLimit: 6 }), 'task-1', expect.any(Function), expect.any(Function))
  expect(texts()).toContain('[NOUS-003] Retomando a correção das pendências da revisão. As etapas já concluídas não rodam de novo.')
})

describe('discussão interna x decisão do dono (RM-026, C32 e H05)', () => {
  const plan = {
    track: ExecutionTrackEnum.DEVELOPMENT,
    summary: 'Criar o índice da busca',
    steps: [{ title: 'Criar o índice', detail: 'src/a.ts' }],
    acceptanceCriteria: [],
    affectedPaths: ['src/a.ts'],
    blockingQuestions: [],
  }
  const verification = { criteria: [], commands: [{ command: 'npm test', result: 'passed', exitCode: 0 }], gaps: [] }

  function buildRealRun(secondPlanAnswer: Record<string, unknown>) {
    const queue = (outputs: unknown[]) => ({
      execute: vi.fn(async () => ({ output: outputs.length > 1 ? outputs.shift() : outputs[0], costUsd: 0.1, executionId: 'exec', turns: 1, durationMs: 1 })),
    })
    const agents = {
      supervisor: queue([plan, { ...plan, handoffAnswer: secondPlanAnswer }]),
      developer: queue([
        { summary: 'dúvida', changedFiles: [], handoff: { to: 'supervisor', reason: 'duas opções', question: 'B-tree ou GIN?', evidence: ['src/a.ts'] } },
        { summary: 'índice criado', changedFiles: ['src/a.ts'], verification },
      ]),
      reviewer: queue([{ approved: true, issues: [] }]),
      documentation: queue([{ summary: 'docs', updatedFiles: [] }]),
      finalizer: queue(['Pronto: índice B-tree criado.']),
    }
    const workflow = new RealTaskExecutionWorkflow(
      agents.supervisor as never,
      agents.developer as never,
      agents.reviewer as never,
      agents.documentation as never,
      agents.finalizer as never,
      { execute: vi.fn() } as never,
    )
    const projects = {
      confirmCard: vi.fn().mockResolvedValue('card'),
      context: vi.fn().mockResolvedValue({ taskCode: 'ORB-010', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
      record: vi.fn(async () => true),
      checkTokens: vi.fn(),
      validateNotCanceled: vi.fn(),
    }
    const collaborators = buildExecuteTaskUseCase(undefined, undefined, projects as unknown as ProjectExecutionService)
    collaborators.taskExecutionWorkflow.run.mockImplementation((async (...args: Parameters<TaskExecutionWorkflow['run']>) => workflow.run(...args)) as never)
    const texts = () => collaborators.taskNotifier.notify.mock.calls.map(([notification]) => notification.text)
    return { execute: () => executeTaskUseCase(projects, collaborators).execute(executeTaskDTO), projects, texts, agents }
  }

  it('a discussion resolved inside the team makes no WhatsApp noise and records who answered what', async () => {
    const run = buildRealRun({ outcome: 'decision', answer: 'Use B-tree.', evidence: ['src/a.ts'] })

    await run.execute()

    const texts = run.texts()
    expect(texts.filter((text) => /B-tree ou GIN|decisão sua/.test(text))).toEqual([])
    expect(texts.filter((text) => /\*Supervisor\* terminou: \d+ passo/.test(text))).toHaveLength(1)
    expect(texts.at(-1)).toContain('Pronto: índice B-tree criado.')
    expect(run.projects.record).toHaveBeenCalledWith(
      expect.objectContaining({ stage: 'question', handoff: expect.objectContaining({ question: 'B-tree ou GIN?' }) }),
    )
    expect(run.projects.record).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: 'answer',
        handoff: expect.objectContaining({ outcome: 'decision', answer: 'Use B-tree.', effect: 'developer_continues' }),
      }),
    )
  })

  it('a decision that depends on the owner produces one clear request with the alternatives and their effect', async () => {
    const run = buildRealRun({
      outcome: 'needs_intervention',
      answer: 'O índice GIN exige migração da tabela de buscas. Faço a migração?',
      evidence: [],
      alternatives: [
        { option: 'Migrar agora', effect: 'buscas por texto ficam rápidas; a tabela fica bloqueada uns minutos' },
        { option: 'Ficar com B-tree', effect: 'sem migração; busca por texto continua lenta' },
      ],
    })

    await run.execute()

    const decisionTexts = run.texts().filter((text) => text.includes('preciso de uma decisão sua'))
    expect(decisionTexts).toHaveLength(1)
    expect(decisionTexts[0]).toContain('Opções:')
    expect(decisionTexts[0]).toContain('Ficar com B-tree: sem migração')
    expect(run.agents.developer.execute).toHaveBeenCalledTimes(1)
    expect(run.projects.record.mock.calls.flat().filter((step) => (step as { stage?: string }).stage === 'blocked')).toHaveLength(1)
  })
})

it('should run a project task in its own worktree and report the delivery branch, never in the project directory', async () => {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'ORB-010', taskTitle: 'Filtro de distância', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(),
  }
  const taskWorkspace = { path: '/tmp/worktrees/orb-010', branch: 'nous/orb-010', base: 'origin/main', repositoryPath: '/tmp/workspace' }
  const taskWorkspacePort = {
    prepare: vi.fn(async () => taskWorkspace),
    deliver: vi.fn(async () => ({ branch: 'nous/orb-010', committed: true, commitSha: 'abc1234', selfRepository: true })),
  }
  const { executeTaskUseCase, taskExecutionWorkflow, taskNotifier } = buildExecuteTaskUseCase(
    undefined,
    undefined,
    projects as unknown as ProjectExecutionService,
    undefined,
    taskWorkspacePort as unknown as TaskWorkspacePort,
  )

  await executeTaskUseCase.execute(executeTaskDTO)

  expect(taskWorkspacePort.prepare).toHaveBeenCalledWith({ repositoryPath: '/tmp/workspace', taskCode: 'ORB-010' })
  expect(taskExecutionWorkflow.run).toHaveBeenCalledWith(
    expect.objectContaining({ workspacePath: '/tmp/worktrees/orb-010' }),
    'task-1',
    expect.any(Function),
    expect.any(Function),
  )
  expect(taskWorkspacePort.deliver).toHaveBeenCalledWith(taskWorkspace, { taskCode: 'ORB-010', title: 'Filtro de distância' })
  expect(taskNotifier.notify).toHaveBeenLastCalledWith(
    expect.objectContaining({
      text: expect.stringContaining(
        'Entregue na branch nous/orb-010 (commit abc1234), em /tmp/worktrees/orb-010. Para colocar no ar, responde *sobe ORB-010*.',
      ),
    }),
  )
})

it('should not commit the worktree when the task is a visual piece', async () => {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'CTX-015', taskTitle: 'Arte', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(),
  }
  const taskWorkspacePort = {
    prepare: vi.fn(async () => ({ path: '/tmp/worktrees/ctx-015', branch: 'nous/ctx-015', base: 'origin/main', repositoryPath: '/tmp/workspace' })),
    deliver: vi.fn(),
  }
  const { executeTaskUseCase, taskExecutionWorkflow, taskNotifier } = buildExecuteTaskUseCase(
    undefined,
    undefined,
    projects as unknown as ProjectExecutionService,
    undefined,
    taskWorkspacePort as unknown as TaskWorkspacePort,
  )
  const state = await taskExecutionWorkflow.run()
  taskExecutionWorkflow.run.mockResolvedValue({ ...state, executionPlan: { ...state.executionPlan, track: ExecutionTrackEnum.VISUAL_ASSET } } as never)

  await executeTaskUseCase.execute(executeTaskDTO)

  expect(taskWorkspacePort.prepare).toHaveBeenCalled()
  expect(taskWorkspacePort.deliver).not.toHaveBeenCalled()
  expect(taskNotifier.notify).not.toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining('Entregue na branch') }))
})

it('should keep running in the project directory when the worktree cannot be prepared', async () => {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'ORB-011', taskTitle: 'x', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(),
  }
  const taskWorkspacePort = { prepare: vi.fn(async () => Promise.reject(new Error('git ausente'))), deliver: vi.fn() }
  const { executeTaskUseCase, taskExecutionWorkflow } = buildExecuteTaskUseCase(
    undefined,
    undefined,
    projects as unknown as ProjectExecutionService,
    undefined,
    taskWorkspacePort as unknown as TaskWorkspacePort,
  )

  await executeTaskUseCase.execute(executeTaskDTO)

  expect(taskExecutionWorkflow.run).toHaveBeenCalledWith(
    expect.objectContaining({ workspacePath: '/tmp/workspace' }),
    'task-1',
    expect.any(Function),
    expect.any(Function),
  )
  expect(taskWorkspacePort.deliver).not.toHaveBeenCalled()
})

import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import type { DeveloperAttachmentType, DeveloperMessageType } from '../../../agents/index.js'
import { CardPendingError } from '../../../project-management/index.js'
import type { AtlasService, ProjectExecutionService } from '../../../project-management/index.js'
import { TaskOriginEnum, TaskStatusEnum } from '../../../tasks/index.js'
import type { CompleteTaskUseCase, FailTaskUseCase, FindTaskByIdUseCase, StartTaskUseCase, TaskOutputDTO } from '../../../tasks/index.js'
import type { TaskNotifierPort } from '../../domain/ports/task-notifier.port.js'
import type { TaskExecutionStateType } from '../workflows/task-execution.state.js'
import type { TaskExecutionWorkflow } from '../workflows/task-execution.workflow.js'
import { ExecuteTaskUseCase } from './execute-task.use-case.js'
import { AgentUsageLimitError } from '../../../../shared/agent-kit/domain/agent-usage-limit.error.js'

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
    documentationReport: undefined,
    learningRoadmapReport: undefined,
    finalMessage: FINAL_MESSAGE,
    totalCostUsd: 0.5,
  }
}

function buildExecuteTaskUseCase(
  attachments?: DeveloperAttachmentType[],
  messages?: DeveloperMessageType[],
  projects?: ProjectExecutionService,
  atlas?: AtlasService,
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
  expect(taskNotifier.notify).toHaveBeenNthCalledWith(1, expect.objectContaining({ text: expect.stringContaining('[CTX-042] Cartão confirmado') }))
  expect(taskNotifier.notify).toHaveBeenLastCalledWith(expect.objectContaining({ text: '[CTX-042] ' + FINAL_MESSAGE }))
})

it('should notify only the new steps when a project task resumes after the card is confirmed', async () => {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'KRO-001', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(async ({ stage }: { stage: string }) => stage !== 'planned'),
    checkTokens: vi.fn(),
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
  expect(texts.some((text) => text.includes('Plano montado'))).toBe(false)
  expect(texts).toContain('[KRO-001] Revisão ok! Vou só atualizar a documentação e já te conto o resultado.')
})

it('should pause instead of failing and warn once with the resume time when the model hits the usage limit', async () => {
  const projects = {
    confirmCard: vi.fn().mockResolvedValue('card'),
    context: vi.fn().mockResolvedValue({ taskCode: 'NOUS-002', trelloCardId: 'card', workspacePath: '/tmp/workspace' }),
    record: vi.fn(async () => true),
    checkTokens: vi.fn(),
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

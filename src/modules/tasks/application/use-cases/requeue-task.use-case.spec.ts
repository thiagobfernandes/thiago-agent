import type { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { TaskEntity } from '../../domain/entities/task.entity.js'
import { TaskOriginEnum } from '../../domain/enums/task-origin.enum.js'
import { TaskStatusEnum } from '../../domain/enums/task-status.enum.js'
import type { TaskQueuePort } from '../../domain/ports/task-queue.port.js'
import type { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { RequeueTaskUseCase } from './requeue-task.use-case.js'

function buildRunningTaskEntity(): TaskEntity {
  const taskEntity = TaskEntity.create({ origin: TaskOriginEnum.WHATSAPP, request: 'Corrigir o fluxo', requesterId: 'dono' })
  taskEntity.start()
  return taskEntity
}

function buildRequeueTaskUseCase(taskEntity: TaskEntity) {
  const afterCommitCallbacks: Array<() => Promise<void>> = []
  const unitOfWork = {
    run: (work: () => Promise<unknown>) => work(),
    afterCommit: async (callback: () => Promise<void>) => afterCommitCallbacks.push(callback),
  }
  const taskRepository = { findOneById: vi.fn(async () => taskEntity), save: vi.fn(async (savedTaskEntity: TaskEntity) => savedTaskEntity) }
  const taskQueue = { enqueue: vi.fn(), enqueueResume: vi.fn() }
  const requeueTaskUseCase = new RequeueTaskUseCase(
    unitOfWork as unknown as UnitOfWorkPort,
    taskRepository as unknown as TaskRepositoryPort,
    taskQueue as unknown as TaskQueuePort,
  )
  return { requeueTaskUseCase, taskQueue, afterCommitCallbacks }
}

describe('RequeueTaskUseCase', () => {
  it('should put a failed task back in the queue as a resume after the commit', async () => {
    const taskEntity = buildRunningTaskEntity()
    taskEntity.fail('o agente falhou')
    const { requeueTaskUseCase, taskQueue, afterCommitCallbacks } = buildRequeueTaskUseCase(taskEntity)

    const taskOutputDTO = await requeueTaskUseCase.execute(taskEntity.id)

    expect(taskOutputDTO.status).toBe(TaskStatusEnum.QUEUED)
    expect(taskOutputDTO.failureReason).toBeUndefined()
    expect(taskQueue.enqueueResume).not.toHaveBeenCalled()
    await Promise.all(afterCommitCallbacks.map((afterCommitCallback) => afterCommitCallback()))
    expect(taskQueue.enqueueResume).toHaveBeenCalledWith(taskEntity.id, { reopenReview: false })
  })

  it('should reopen the review when the task finished with the review rejected', async () => {
    const taskEntity = buildRunningTaskEntity()
    taskEntity.complete({ result: 'ficaram pendências', reviewApproved: false, totalCostUsd: 1 })
    const { requeueTaskUseCase, taskQueue, afterCommitCallbacks } = buildRequeueTaskUseCase(taskEntity)

    await requeueTaskUseCase.execute(taskEntity.id)
    await Promise.all(afterCommitCallbacks.map((afterCommitCallback) => afterCommitCallback()))

    expect(taskQueue.enqueueResume).toHaveBeenCalledWith(taskEntity.id, { reopenReview: true })
  })

  it('should refuse a task that finished well', async () => {
    const taskEntity = buildRunningTaskEntity()
    taskEntity.complete({ result: 'pronto', reviewApproved: true, totalCostUsd: 1 })
    const { requeueTaskUseCase } = buildRequeueTaskUseCase(taskEntity)

    await expect(requeueTaskUseCase.execute(taskEntity.id)).rejects.toBeInstanceOf(DomainException)
  })
})

import { Logger } from '@nestjs/common'
import type { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import type { OutboxRepositoryPort } from '../../../../shared/outbox/application/ports/outbox.repository.port.js'
import type { OutboxTriggerPort } from '../../../../shared/outbox/application/ports/outbox-trigger.port.js'
import { OutboxStatusEnum } from '../../../../shared/outbox/domain/outbox-status.enum.js'
import { OutboxDispatcherService, OutboxHandlerRegistry, OutboxMessageEntity, OutboxService } from '../../../../shared/outbox/index.js'
import type { TaskEntity } from '../../domain/entities/task.entity.js'
import { TaskOriginEnum } from '../../domain/enums/task-origin.enum.js'
import type { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { CreateTaskUseCase } from './create-task.use-case.js'

// C21: a intenção de publicar (linha na outbox) é gravada com a tarefa. Os dados sobrevivem ao "processo"; cada
// `startProcess` monta serviços novos sobre eles, como depois de um reinício.
function buildDurableState() {
  const outboxRows = new Map<string, OutboxMessageEntity>()
  const tasks = new Map<string, TaskEntity>()
  const outboxRepository = {
    enqueue: async (outboxMessageEntity: OutboxMessageEntity) => {
      if (![...outboxRows.values()].some((row) => row.toProps().idempotencyKey === outboxMessageEntity.toProps().idempotencyKey))
        outboxRows.set(outboxMessageEntity.id, outboxMessageEntity)
    },
    findDue: async (now: Date) => [...outboxRows.values()].filter((row) => row.status === OutboxStatusEnum.PENDING && row.nextAttemptAt <= now),
    save: async (outboxMessageEntity: OutboxMessageEntity) => void outboxRows.set(outboxMessageEntity.id, outboxMessageEntity),
  }
  const taskRepository = {
    save: async (taskEntity: TaskEntity) => (tasks.set(taskEntity.id, taskEntity), taskEntity),
    findOneById: async (id: string) => tasks.get(id)!,
  }
  return { outboxRows, tasks, outboxRepository, taskRepository }
}

function startProcess(state: ReturnType<typeof buildDurableState>, { crashAfterCommit = false } = {}) {
  const enqueuedTaskIds: string[] = []
  const taskQueue = { enqueue: vi.fn(async (taskId: string) => void enqueuedTaskIds.push(taskId)), enqueueResume: vi.fn(), findJobState: vi.fn() }
  // Queda logo depois do commit: o disparo imediato (afterCommit) nunca roda.
  const unitOfWork = {
    run: async <T>(work: () => Promise<T>) => work(),
    afterCommit: async (callback: () => Promise<void>) => (crashAfterCommit ? undefined : callback()),
  }
  const outboxRepository = state.outboxRepository as unknown as OutboxRepositoryPort
  const outboxHandlerRegistry = new OutboxHandlerRegistry()
  const outboxService = new OutboxService(unitOfWork as UnitOfWorkPort, outboxRepository, { trigger: async () => undefined } as OutboxTriggerPort)
  const createTaskUseCase = new CreateTaskUseCase(
    unitOfWork as UnitOfWorkPort,
    state.taskRepository as unknown as TaskRepositoryPort,
    taskQueue,
    outboxHandlerRegistry,
    outboxService,
  )
  const outboxDispatcher = new OutboxDispatcherService(outboxRepository, outboxHandlerRegistry)
  return { createTaskUseCase, outboxDispatcher, enqueuedTaskIds }
}

describe('CreateTaskUseCase + outbox: recuperação depois de queda (C21)', () => {
  beforeEach(() => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined))
  afterEach(() => vi.restoreAllMocks())

  it('should publish once after a restart when the process died between persisting the task and enqueueing it', async () => {
    const state = buildDurableState()
    const crashed = startProcess(state, { crashAfterCommit: true })
    const taskOutputDTO = await crashed.createTaskUseCase.execute({ origin: TaskOriginEnum.API, request: 'pedido sintético' })
    expect(crashed.enqueuedTaskIds).toEqual([])

    const restarted = startProcess(state)
    await restarted.outboxDispatcher.dispatchDue()
    await restarted.outboxDispatcher.dispatchDue()

    expect(restarted.enqueuedTaskIds).toEqual([taskOutputDTO.id])
    expect([...state.outboxRows.values()].map((row) => row.status)).toEqual([OutboxStatusEnum.DONE])
  })

  it('should not enqueue again when the delivery is retried after the task already started', async () => {
    const state = buildDurableState()
    const first = startProcess(state, { crashAfterCommit: true })
    const taskOutputDTO = await first.createTaskUseCase.execute({ origin: TaskOriginEnum.API, request: 'pedido sintético' })
    const [outboxMessageEntity] = state.outboxRows.values()
    // Queda depois do handler enfileirar e antes de marcar a linha como concluída: ela continua pendente.
    await first.outboxDispatcher.dispatchDue()
    state.outboxRows.set(outboxMessageEntity.id, OutboxMessageEntity.restore({ ...outboxMessageEntity.toProps(), status: OutboxStatusEnum.PENDING }))
    state.tasks.get(taskOutputDTO.id)!.start()

    const restarted = startProcess(state)
    await restarted.outboxDispatcher.dispatchDue()

    expect(first.enqueuedTaskIds).toEqual([taskOutputDTO.id])
    expect(restarted.enqueuedTaskIds).toEqual([])
  })
})

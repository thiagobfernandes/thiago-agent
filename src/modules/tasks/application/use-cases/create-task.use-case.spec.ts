import type { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { TaskOriginEnum } from '../../domain/enums/task-origin.enum.js'
import type { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { CreateTaskUseCase } from './create-task.use-case.js'

it('persists managed work without dispatching it and preserves immediate intake for classification', async () => {
  const unit = { run: async (fn: () => Promise<unknown>) => fn(), afterCommit: async (fn: () => Promise<void>) => fn() }
  const repository = { save: vi.fn(async (value) => value) }
  const queue = { enqueue: vi.fn(), enqueueResume: vi.fn(), findJobState: vi.fn() }
  const create = new CreateTaskUseCase(unit as UnitOfWorkPort, repository as unknown as TaskRepositoryPort, queue)
  const input = { origin: TaskOriginEnum.API, request: 'Contexty' }
  await create.execute(input, 'after-card')
  expect(repository.save).toHaveBeenCalledTimes(1)
  expect(queue.enqueue).not.toHaveBeenCalled()
  const intake = await create.execute(input)
  expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(intake.id)
})

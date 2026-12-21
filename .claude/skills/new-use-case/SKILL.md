---
name: new-use-case
description: Cria um caso de uso na camada application de um módulo (src/modules/<m>/application/use-cases), com DTOs de entrada/saída, validações em métodos privados e teste unitário com ports falsos. Use ao adicionar qualquer operação de negócio.
---

# Novo caso de uso

Leia antes: `.claude/rules/01-clean-code.md`, `03-errors-and-responses.md`, `04-dtos-and-validation.md`.

## Passos

1. Arquivo `application/use-cases/<verbo>-<entidade>.use-case.ts`, classe `<Verbo><Entidade>UseCase implements UseCasePort<Input, Output>`.
2. Entrada: `type` em `application/dtos/<verbo>-<entidade>.dto.ts` (`XxxDTO`). Saída: `XxxOutputDTO` com `static fromEntity`.
3. Injete **ports** (classes abstratas do domínio), nunca adapters.
4. `execute` conta a história em passos; detalhes em `private` (`validate*`, `build*`, `save*`).
5. Erros: `DomainException('<operação>-<entidade>', '<tipo>', '<detalhe>', ExceptionStatusEnum.X)`.
6. Lê e grava mais de uma coisa, ou valida antes de gravar → envolva o `execute` em `this.unitOfWork.run(...)`. Efeitos externos (fila, WhatsApp, agentes) vão em `this.unitOfWork.afterCommit(...)`, nunca dentro da transação.
7. Registre em `providers` do módulo; se outro módulo usar, adicione a `exports` e ao `index.ts`.
8. Teste ao lado: `<verbo>-<entidade>.use-case.spec.ts`.

## Template

```typescript
import { Injectable } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { TaskEntity } from '../../domain/entities/task.entity.js'
import { TaskQueuePort } from '../../domain/ports/task-queue.port.js'
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { CreateTaskDTO } from '../dtos/create-task.dto.js'
import { TaskOutputDTO } from '../dtos/task-output.dto.js'

@Injectable()
export class CreateTaskUseCase implements UseCasePort<CreateTaskDTO, TaskOutputDTO> {
  constructor(
    private readonly taskRepository: TaskRepositoryPort,
    private readonly taskQueue: TaskQueuePort,
    private readonly unitOfWork: UnitOfWorkPort,
  ) {}

  async execute(createTaskDTO: CreateTaskDTO): Promise<TaskOutputDTO> {
    this.validateRequest(createTaskDTO)
    return this.unitOfWork.run(async () => {
      const taskEntity = await this.taskRepository.save(TaskEntity.create(createTaskDTO))
      // Só enfileira depois do commit: o worker nunca pega uma task que sofreu rollback.
      await this.unitOfWork.afterCommit(() => this.enqueueTask(taskEntity))
      return TaskOutputDTO.fromEntity(taskEntity)
    })
  }

  private validateRequest(createTaskDTO: CreateTaskDTO): void {
    if (!createTaskDTO.request?.trim()) {
      throw new DomainException('create-task', 'invalid payload', 'request text is required', ExceptionStatusEnum.BAD_REQUEST)
    }
  }

  private async enqueueTask(taskEntity: TaskEntity): Promise<void> {
    await this.taskQueue.enqueue(taskEntity.id)
  }
}
```

## Template de teste

```typescript
describe('CreateTaskUseCase', () => {
  const taskRepository = { save: vi.fn(async (taskEntity: TaskEntity) => taskEntity), findMany: vi.fn(), findOneById: vi.fn() } satisfies TaskRepositoryPort
  const taskQueue = { enqueue: vi.fn(async () => undefined) } satisfies TaskQueuePort
  // Unidade de trabalho falsa: executa direto, sem transação.
  const unitOfWork = { run: async (work) => work(), afterCommit: async (callback) => callback() } satisfies UnitOfWorkPort
  const createTaskUseCase = new CreateTaskUseCase(taskRepository, taskQueue, unitOfWork)

  beforeEach(() => vi.clearAllMocks())

  it('should enqueue the task when the request is valid', async () => {
    const taskOutputDTO = await createTaskUseCase.execute({ request: 'criar endpoint' })

    expect(taskQueue.enqueue).toHaveBeenCalledWith(taskOutputDTO.id)
  })

  it('should reject an empty request', async () => {
    await expect(createTaskUseCase.execute({ request: '  ' })).rejects.toThrow(DomainException)
  })
})
```

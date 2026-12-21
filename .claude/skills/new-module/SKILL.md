---
name: new-module
description: Cria ou preenche um módulo de feature em src/modules/<nome> seguindo a arquitetura hexagonal + modular do projeto (domain, application, infrastructure, presentation, index.ts, <nome>.module.ts). Use ao criar um módulo novo ou implementar o primeiro recurso de um módulo esqueleto (tasks, whatsapp, orchestration).
---

# Novo módulo

Leia antes: `.claude/rules/00-architecture.md`, `01-clean-code.md`, `02-naming.md`.

## Passos

1. **Pastas** (crie só as que forem usadas; remova os `.gitkeep` das que receberem arquivos):
   ```
   src/modules/<nome>/
   ├── index.ts
   ├── <nome>.module.ts
   ├── domain/{entities,enums,types,ports}/
   ├── application/{use-cases,dtos}/
   ├── infrastructure/{persistence,queue,...}/
   └── presentation/http/{schemas,guards,mappers}/
   ```
2. **Domínio primeiro**: entidade pura + enums + ports (classes abstratas). Nenhum import de Nest/TypeORM aqui.
3. **Casos de uso** (skill `new-use-case`): dependem só dos ports.
4. **Adapters** de infraestrutura que estendem os ports (`XxxTypeormRepository extends BaseRepository<XxxOrmEntity>`, `XxxBullmqAdapter`, clients HTTP).
5. **Presentation**: controller fino + schema Joi (`XxxSchema` com `static readonly`).
6. **Módulo** liga port → adapter e exporta só os casos de uso públicos.
7. **index.ts** exporta a API pública.
8. Registre o módulo em `src/app.module.ts` (`imports`).
9. Variáveis de ambiente novas: `XxxEnvironmentSchema` em `infrastructure/` + `.env.example`.
10. Testes da entidade e dos casos de uso. Rode `npm run build && npm test && npm run lint`.

## Templates

### Entidade de domínio
```typescript
import { randomUUID } from 'node:crypto'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { TaskStatusEnum } from '../enums/task-status.enum.js'

export type TaskPropsType = { id: string; request: string; status: TaskStatusEnum; createdAt: Date; updatedAt: Date }
export type CreateTaskPropsType = Pick<TaskPropsType, 'request'>

// BaseEntity<Props> já fornece props, id, createdAt e toProps()
export class TaskEntity extends BaseEntity<TaskPropsType> {
  private constructor(taskProps: TaskPropsType) {
    super(taskProps)
  }

  static create(createTaskProps: CreateTaskPropsType): TaskEntity {
    const now = new Date()
    return new TaskEntity({ ...createTaskProps, id: randomUUID(), status: TaskStatusEnum.PENDING, createdAt: now, updatedAt: now })
  }

  static restore(taskProps: TaskPropsType): TaskEntity {
    return new TaskEntity({ ...taskProps })
  }

  get status(): TaskStatusEnum {
    return this.props.status
  }

  start(): void {
    this.validateTransition('start-task', [TaskStatusEnum.QUEUED])
    this.props.status = TaskStatusEnum.RUNNING
    this.props.updatedAt = new Date()
  }

  private validateTransition(operation: string, allowedStatuses: TaskStatusEnum[]): void {
    if (!allowedStatuses.includes(this.props.status)) {
      throw new DomainException(operation, 'invalid status', `task ${this.props.id} is ${this.props.status}`, ExceptionStatusEnum.CONFLICT)
    }
  }
}
```

### Port
```typescript
// RepositoryPort<Model, Filter> já declara save, findMany e findOneById: acrescente só o específico.
export abstract class TaskRepositoryPort extends RepositoryPort<TaskEntity, TaskFilterType> {}
```

### Persistência (ORM entity com fromModel/toModel + Repositório sobre BaseRepository)
```typescript
@Entity('tasks')
export class TaskOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'text', name: 'request' })
  request: string

  @Column({ type: 'text', name: 'result', nullable: true })
  result: string | null

  static fromModel(taskEntity: TaskEntity): TaskOrmEntity {
    const taskProps = taskEntity.toProps()
    const taskOrmEntity = new TaskOrmEntity()
    taskOrmEntity.id = taskProps.id
    taskOrmEntity.request = taskProps.request
    taskOrmEntity.result = taskProps.result ?? null
    return taskOrmEntity
  }

  toModel(): TaskEntity {
    return TaskEntity.restore({ id: this.id, request: this.request, result: this.result ?? undefined })
  }
}

// domain/types/task-filter.type.ts
export type TaskFilterType = { status?: TaskStatusEnum | TaskStatusEnum[]; requesterId?: string; createdAt?: DateRangeFilterType }

@Injectable()
export class TaskTypeormRepository extends BaseRepository<TaskOrmEntity, TaskEntity, TaskFilterType> implements TaskRepositoryPort {
  protected readonly resourceName = 'Task'
  protected readonly resourceLabel = 'Tarefa'

  // O Repository é resolvido pelo TransactionalManager: entra sozinho na transação do UnitOfWorkPort.run
  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, TaskOrmEntity)
  }

  // save, findMany, findAll e findOneById vêm do BaseRepository
}
```

Listagem no controller:
```typescript
static readonly listQuery = PagedRequestSchema.buildListQuery({
  filter: { status: Joi.string().valid(...Object.values(TaskStatusEnum)) },
  search: { request: Joi.string().trim() },
  orderBy: ['createdAt'],
})

@Get()
async findMany(@Query({ schema: TaskSchema.listQuery }) query: PagedRequestType<TaskFilterType>): Promise<ResponseDTO<PagedDataDTO<TaskOutputDTO>>> {
  const [taskOutputDTOs, count] = await this.findManyTasksUseCase.execute(query)
  return new ResponseDTO(HttpStatus.OK, 'Tasks retrieved', new PagedDataDTO(taskOutputDTOs, query.page, query.pageSize, count))
}
```

### Controller + schema
```typescript
// presentation/http/schemas/task.schema.ts
export type CreateTaskBodyType = { request: string }
export class TaskSchema {
  static readonly taskId = Joi.string().uuid().required()
  static readonly createTaskBody = Joi.object<CreateTaskBodyType>({ request: Joi.string().trim().min(3).required() })
}

// presentation/http/task.controller.ts
import type { CreateTaskBodyType } from './schemas/task.schema.js'
import { TaskSchema } from './schemas/task.schema.js'

@Controller('tasks')
export class TaskController {
  constructor(private readonly createTaskUseCase: CreateTaskUseCase) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body({ schema: TaskSchema.createTaskBody }) createTaskBody: CreateTaskBodyType): Promise<ResponseDTO<TaskOutputDTO>> {
    const taskOutputDTO = await this.createTaskUseCase.execute(createTaskBody)
    return new ResponseDTO(HttpStatus.CREATED, 'Task created', taskOutputDTO)
  }
}
```

### Módulo e index
```typescript
const useCases = [CreateTaskUseCase, FindTaskByIdUseCase]

@Module({
  imports: [TypeOrmModule.forFeature([TaskOrmEntity])],
  controllers: [TaskController],
  providers: [...useCases, { provide: TaskRepositoryPort, useClass: TaskTypeormRepository }],
  exports: [...useCases],
})
export class TasksModule {}

// index.ts — única porta de entrada para outros módulos
export { TasksModule } from './tasks.module.js'
export { CreateTaskUseCase } from './application/use-cases/create-task.use-case.js'
export { TaskOutputDTO } from './application/dtos/task-output.dto.js'
```

## Checklist final
- [ ] Domínio sem imports de framework
- [ ] Casos de uso dependem de ports, não de adapters
- [ ] Nenhum import de outro módulo fora do `index.ts` dele
- [ ] Controller não contém regra; retorna `ResponseDTO` com DTO de saída
- [ ] Env nova no schema + `.env.example`
- [ ] Testes passando, `npm run lint` limpo

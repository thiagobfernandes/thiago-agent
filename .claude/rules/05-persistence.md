---
paths:
  - 'src/**/infrastructure/persistence/**'
  - 'src/**/domain/entities/**'
  - 'src/shared/infrastructure/database/**'
---

# Persistência

Estrutura herdada do `BaseRepository` do innocenti-architecture / acme: repositório base com `findMany` paginado, filtros genéricos e conversão **na própria ORM entity** (`fromModel` / `toModel`).

## Entidade de domínio ≠ ORM entity

- `TaskEntity` (domain): classe pura que estende `BaseEntity<TaskPropsType>` (`shared/domain/entities/base.entity.ts`, que já fornece `props`, `id`, `createdAt` e `toProps()` com cópia profunda), construtor privado, `static create(...)` para nova instância e `static restore(...)` para reidratar. Getters de leitura; mudança de estado só por métodos com validação (`start`, `complete`, `fail`).
- `TaskOrmEntity` (infrastructure): decorators TypeORM, colunas `snake_case` via `name:`, campos opcionais como `| null`. É **o único ponto que conhece as duas formas**:
  - `static fromModel(taskEntity): TaskOrmEntity` — domínio → banco, campo a campo, `undefined → null`;
  - `toModel(): TaskEntity` — banco → domínio via `TaskEntity.restore`, `null → undefined`.
- O domínio nunca importa a ORM entity (a dependência aponta para dentro). Não crie `*.mapper.ts` de persistência: a conversão mora na ORM entity.

```typescript
@Entity('tasks')
export class TaskOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' }) id: string
  @Column({ type: 'text', name: 'result', nullable: true }) result: string | null

  static fromModel(taskEntity: TaskEntity): TaskOrmEntity {
    const taskProps = taskEntity.toProps()
    const taskOrmEntity = new TaskOrmEntity()
    taskOrmEntity.id = taskProps.id
    taskOrmEntity.result = taskProps.result ?? null
    return taskOrmEntity
  }

  toModel(): TaskEntity {
    return TaskEntity.restore({ id: this.id, result: this.result ?? undefined })
  }
}
```

Referência real: `src/shared/agent-kit/infrastructure/persistence/agent-execution.orm-entity.ts`.

## BaseRepository (`src/shared/infrastructure/database/base.repository.ts`)

`BaseRepository<OrmEntity, Model, FilterShape>` — todo adapter TypeORM estende. Implementa o port genérico `RepositoryPort<Model, FilterShape>` (`shared/domain/ports/repository.port.ts`). Composição sobre o `Repository<OrmEntity>` do TypeORM (não `extends Repository`), resolvido a cada chamada pelo `TransactionalManager`: dentro de `UnitOfWorkPort.run` entra na transação automaticamente.

| Método                                                          | O que faz                                                                                 |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `save(model)`                                                   | `fromModel` → `repository.save` → `toModel`                                               |
| `findMany(query, options?)`                                     | `findAndCount` paginado: `[Model[], total]`                                               |
| `findAll(query, options?)`                                      | mesma consulta, sem paginação                                                             |
| `findOneById(id)`                                               | lança NOT_FOUND quando não existe                                                         |
| `assertEveryExistsByIds(ids)`                                   | lança NOT_FOUND listando os ids inexistentes                                              |
| `findOneOrFail(options)` / `findOneByOrFail(where)` (protected) | lança NOT_FOUND via `notFound()`                                                          |
| `notFound(detail?)` (protected)                                 | `DomainException('find-<resource>', '<resourceLabel> não encontrado(a)', ..., NOT_FOUND)` |

A consulta usa `FindManyOptionsType<FilterShape>` (`src/shared/domain/types/find-many-options.type.ts`), traduzida pelo `TypeormFindManyAdapter`:

| Campo                               | Tradução                                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `filter`                            | igualdade; array → `IN`; `null` → `IS NULL`; `{ from, to }` → intervalo de datas; objeto → relação aninhada |
| `businessRulesFilter`               | igual ao `filter`, mas imposto pelo caso de uso (permissão/regra), nunca vindo do cliente                   |
| `search`                            | cada campo vira `ILIKE '%valor%'`, combinados com OR (cada OR mantém `filter` e `businessRulesFilter`)      |
| `includes`                          | `['events', 'task.owner']` → `relations: { events: true, task: { owner: true } }`                           |
| `order`                             | `{ startedAt: 'DESC' }`                                                                                     |
| `page` / `pageSize` / `unPaginated` | `skip`/`take`, com `page` começando em 1                                                                    |

`FilterShape` é um tipo de filtro do domínio (`AgentExecutionFilterType`), declarando só os campos consultáveis.

## Repositórios

- O port estende o genérico: `abstract class TaskRepositoryPort extends RepositoryPort<TaskEntity, TaskFilterType>` (já declara `save`, `findMany`, `findOneById`) e acrescenta só métodos específicos do recurso.
- O adapter:

```typescript
@Injectable()
export class TaskTypeormRepository extends BaseRepository<TaskOrmEntity, TaskEntity, TaskFilterType> implements TaskRepositoryPort {
  protected readonly resourceName = 'Task'
  protected readonly resourceLabel = 'Tarefa'

  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, TaskOrmEntity)
  }
}
```

- `save`, `findMany`, `findAll` e `findOneById` vêm da base: não reescreva. Implemente só o que for específico do recurso.
- Sempre devolve **entidade de domínio**, nunca ORM entity (a base já converte com `toModel`).
- Uma tabela filha com repositório próprio (ex: `AgentExecutionEventTypeormRepository`) também estende `BaseRepository` e é injetada no repositório pai, que expõe o port.
- Registre a ORM entity no módulo dono: `TypeOrmModule.forFeature([TaskOrmEntity])`. Outro módulo não lê a tabela diretamente: consome um caso de uso.

## Listagens (borda HTTP)

- Query: `PagedRequestSchema.buildListQuery({ filter, search, includes, orderBy })` (`shared/presentation/http/schemas/paged-request.schema.ts`). O Fastify usa `qs`, então `?filter[status]=RUNNING&includes[]=events` chega como objeto.
- Resposta: `new ResponseDTO(HttpStatus.OK, 'Tasks retrieved', new PagedDataDTO(taskOutputDTOs, query.page, query.pageSize, count))`.
- O caso de uso adiciona `businessRulesFilter` quando houver restrição de acesso.

## Transações: unidade de trabalho (`UnitOfWorkPort`)

Um caso de uso inteiro roda numa transação só: ou tudo é gravado, ou nada.

| Peça                   | Arquivo                                                               | Papel                                                                                                |
| ---------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `UnitOfWorkPort`       | `shared/application/ports/unit-of-work.port.ts`                       | Contrato que a aplicação conhece: `run(work)` e `afterCommit(callback)`                              |
| `TypeormUnitOfWork`    | `shared/infrastructure/database/transactions/typeorm-unit-of-work.ts` | Abre `dataSource.transaction` e guarda o `EntityManager` no `TransactionContext` (AsyncLocalStorage) |
| `TransactionalManager` | `.../transactions/transactional-manager.ts`                           | O que os repositórios usam: dentro de `run` entrega o manager da transação; fora, o padrão           |

```typescript
async execute(createMilestoneDTO: CreateMilestoneDTO): Promise<MilestoneOutputDTO> {
  return this.unitOfWork.run(async () => {
    await this.goalRepository.findOneById(createMilestoneDTO.goalId)   // lê e grava na MESMA transação
    const milestoneEntity = await this.milestoneRepository.save(MilestoneEntity.create(createMilestoneDTO))
    await this.unitOfWork.afterCommit(() => this.notifyMilestoneCreated(milestoneEntity))
    return MilestoneOutputDTO.fromEntity(milestoneEntity)
  })
}
```

- **Quando usar**: o caso de uso lê e grava mais de uma coisa, ou valida algo antes de gravar.
- **`run` aninhado** entra na transação de fora: um caso de uso pode chamar outro sem abrir duas transações.
- **Efeitos externos** (fila, WhatsApp, HTTP, agentes) vão em `afterCommit`: rodam só depois do commit, nunca após rollback. Dentro de `run` eles seguram a transação aberta e não são desfeitos por rollback.
- `afterCommit` fora de uma transação roda na hora. Falha num callback só é logada (`transaction.after_commit.failed`): o commit já aconteceu. Não use para limpeza.
- Agentes nunca rodam dentro de `run`: duram minutos e seguram a transação, e a telemetria deles entraria na transação e seria perdida num rollback.
- Em teste de caso de uso, use o falso `{ run: async (work) => work(), afterCommit: async (callback) => callback() } satisfies UnitOfWorkPort`.

## Schema do banco

- `DB_SYNCHRONIZE=true` só em desenvolvimento local. Em qualquer ambiente compartilhado use migrations do TypeORM.
- Tabelas no plural em `snake_case`; índices `idx_<tabela>_<colunas>` para cada filtro frequente (ex: `agent_executions`: task_id, session_id, agent_id+started_at, started_at).
- Performance: carregue relações só quando o caso de uso precisa (`includes`); use `select` específico em listagens.

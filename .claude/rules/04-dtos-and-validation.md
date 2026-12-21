# DTOs, schemas e validação

## Onde valida o quê

| Camada | Valida | Ferramenta |
|---|---|---|
| presentation | **formato** do payload (tipos, obrigatórios, tamanhos) | Joi via `@Body({ schema })` / `@Param(name, { schema })` / `@Query({ schema })` |
| application | regras que dependem de estado (existe? duplicado?) | `validate*` privados + `DomainException` |
| domain | invariantes da entidade (transições, valores válidos) | métodos da entidade |

Joi implementa Standard Schema; o `StandardSchemaValidationPipe` global valida e entrega ao handler o valor já convertido.

## Schemas HTTP (padrão de classe com static readonly)

```typescript
export type CreateTaskBodyType = { requesterId: string; request: string }

export class TaskSchema {
  static readonly taskId = Joi.string().uuid().required()
  static readonly createTaskBody = Joi.object<CreateTaskBodyType>({
    requesterId: Joi.string().trim().required(),
    request: Joi.string().trim().min(3).required(),
  })
}
```

- Um arquivo de schema por recurso em `presentation/http/schemas/`. Campos reutilizáveis viram `static readonly` e são compostos.
- O tipo do corpo (`CreateTaskBodyType`) fica ao lado do schema e é importado com `import type` no controller.
- Payloads de terceiros: valide só o que usa e permita o resto (`.unknown(true)`).

## DTOs da aplicação

- **Entrada** (`CreateTaskDTO`): `type` simples. O controller monta a partir do body + contexto (ex: `origin: TaskOriginEnum.API`).
- **Saída** (`TaskOutputDTO`): classe com `static fromEntity(entity)` que mapeia **campo a campo** (explícito, sem spread da entidade):

```typescript
static fromEntity(taskEntity: TaskEntity): TaskOutputDTO {
  const taskOutputDTO = new TaskOutputDTO()
  taskOutputDTO.id = taskEntity.id
  taskOutputDTO.status = taskEntity.status
  taskOutputDTO.result = taskEntity.result
  return taskOutputDTO
}
```

Listagens: query com `PagedRequestSchema.buildListQuery(...)` e resposta com `PagedDataDTO` (ver `05-persistence.md`).

Ordem das propriedades no DTO: id → obrigatórias → opcionais → relacionamentos → arrays → calculadas → flags/datas.

## Variáveis de ambiente

- Cada contexto declara seu schema Joi + tipo: `XxxEnvironmentSchema` / `XxxEnvironmentType`.
  - Transversais em `shared/infrastructure/schemas/`; específicas do módulo em `modules/<m>/infrastructure/`.
- Leia sempre com `createEnvironment(XxxEnvironmentSchema)`: valida, aplica defaults e falha na inicialização se faltar algo.
- Nunca leia `process.env.X` solto no código. Toda variável nova entra no schema **e** no `.env.example`.

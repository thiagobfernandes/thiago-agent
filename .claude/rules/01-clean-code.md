# Clean Code — padrões do autor

Estas regras vêm do código de referência do autor (projetos `acme-admin-service` e `innocenti-architecture`). Seguem valendo aqui, adaptadas à arquitetura hexagonal.

## 1. Método público conta uma história

O método público de um caso de uso lê como uma lista de passos; cada passo é um método privado com nome de intenção.

```typescript
async execute(createTaskDTO: CreateTaskDTO): Promise<TaskOutputDTO> {
  this.validateRequest(createTaskDTO)
  const taskEntity = await this.taskRepository.save(TaskEntity.create(createTaskDTO))
  await this.enqueueTask(taskEntity)
  return TaskOutputDTO.fromEntity(taskEntity)
}
```

- Um caso de uso faz **uma** coisa. Os passos são funções menores (ver seção 2).

## 2. Funções pequenas que compõem funções maiores

Cada função faz **uma** coisa, num **único nível de abstração**. Funções maiores não implementam detalhes: elas **compõem** funções menores, como uma frase composta de palavras.

```typescript
// Nível alto: só orquestra (lê como o fluxo do negócio)
async run(definition, input) {
  const agentExecutionEntity = await this.agentExecutionTracker.start(...)
  return CorrelationContext.run(correlationContext, () => this.executeTracked(definition, input, model, agentExecutionEntity))
}

// Nível médio: decide sucesso x falha
private async executeTracked(...) {
  const resultMessage = await this.executeQueryOrFail(...)
  const agentExecutionMetrics = this.extractMetrics(resultMessage)
  ...
}

// Nível baixo: um detalhe técnico cada
private extractMetrics(resultMessage) { ... this.extractTokenUsage(resultMessage) ... }
private extractTokenUsage(resultMessage) { ... }
private extractRequestedToolNames(assistantMessage) { ... }
```

Referência real: `src/shared/agent-kit/infrastructure/claude-agent-sdk.runtime.ts`.

Regras práticas:

- **Tamanho**: alvo de até ~15 linhas por função; acima de ~25 é sinal obrigatório de extração.
- **Um nível de abstração**: não misture chamada de caso de uso com manipulação de string/array na mesma função. Desça o detalhe para uma função com nome de intenção.
- **Bloco com comentário explicando "o que faz"** → vira função com esse nome. Comentário fica só para o **porquê**.
- **`if/else` com corpo grande** → cada ramo vira função (`logFinishedRequest`, `trackStreamMessage`). Prefira guard clauses com `return` antecipado a `else`.
- **Laços com lógica** → extraia o corpo (`trackStreamMessage(message)`) ou use `map/filter/reduce` com função nomeada.
- **Parâmetros**: até 3 posicionais; acima disso, um objeto tipado (`StartAgentExecutionPropsType`).
- **Funções de baixo nível puras** sempre que possível (sem efeito colateral, sem `this` mutável): `build*`, `extract*`, `map*`, `is*`. São as mais fáceis de reutilizar e testar.
- **Leitura de cima para baixo**: métodos privados aparecem na ordem em que são chamados, do mais alto para o mais baixo nível.

## 3. Reutilização de código

Código repetido é regra duplicada: na próxima mudança uma das cópias fica para trás.

- **Regra de três**: na segunda ocorrência parecida, avalie; na terceira, extraia obrigatoriamente. Blocos que diferem só no dado de entrada viram uma função parametrizada.
- **Onde colocar o código reutilizado** (do mais local ao mais global, suba só quando houver um segundo consumidor):

  | Escopo do reuso                               | Onde                                                                          | Exemplo real                                                                      |
  | --------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
  | Dentro da classe                              | método `private`                                                              | `persistSafely`, `buildEvent`, `buildLogFields` no `AgentExecutionTrackerService` |
  | Entre classes do mesmo módulo                 | classe/função no próprio módulo (`*.factory.ts`, `*.adapter.ts`, helper puro) | `TypeormFindManyAdapter`                                                          |
  | Comportamento comum de uma família de classes | classe base abstrata (template method)                                        | `BaseAgent`, `BaseWorkflow`, `BaseRepository`                                     |
  | Entre módulos                                 | `src/shared/` (kernel) ou caso de uso exportado no `index.ts` do módulo dono  | `LogSanitizer`, `CorrelationContext`, `createEnvironment`                         |
  | Conjuntos de valores                          | constante/enum compartilhado                                                  | `AgentToolPresets`, `LogEventEnum`                                                |

- **Generics para formas que se repetem com tipos diferentes**: quando várias classes têm a mesma estrutura e só mudam os tipos, escreva uma vez com parâmetro de tipo, em vez de copiar.

  | Generic                                                                         | Evita repetir                                                                |
  | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
  | `BaseEntity<Props>`                                                             | `props`, getters de `id`/`createdAt`, `toProps()` com cópia em toda entidade |
  | `RepositoryPort<Model, Filter>`                                                 | `save` / `findMany` / `findOneById` declarados em todo port                  |
  | `BaseRepository<OrmEntity, Model, Filter>`                                      | implementação de CRUD, paginação, filtros e NOT_FOUND em todo adapter        |
  | `UseCasePort<Input, Output>`, `BaseAgent<Input, Output>`, `BaseWorkflow<State>` | contrato de execução de casos de uso, agentes e workflows                    |
  | `createAgentNode<State, Input, Output>`                                         | nó LangGraph tipado sem reescrever o mapeamento                              |
  | `FindManyOptionsType<Shape>`, `PagedDataDTO<Data>`, `ResponseDTO<Data>`         | tipos de consulta e de resposta para cada recurso                            |

  Regras: restrinja o parâmetro (`Props extends BaseEntityPropsType`, `OrmEntity extends ModelConvertibleType<Model>`) para o corpo genérico poder usar os campos; dê nomes descritivos (`Model`, `FilterShape`, `Output`), não `T`/`U`, quando houver mais de um parâmetro; deixe a inferência trabalhar nas chamadas; nunca use generic para esconder `any` (`as unknown as T` só na fronteira com libs externas).

- **Funções de ordem superior** para padrões de controle repetidos: passe o que varia como função (`persistSafely(entity, () => repository.save(...))`, `createAgentNode({ mapInput, mapOutput })`).
- **Composição antes de herança**: herança só para contrato estável com passos fixos (`BaseAgent` exige `definition` + `buildPrompt`). Para o resto, injete colaboradores.
- **Não abstraia cedo demais**: abstração para um único uso, com flags booleanas para "modos", é pior que duplicação. Extraia quando o segundo uso real aparecer.
- **Antes de escrever, procure**: verifique `src/shared/` e o `index.ts` dos módulos; não recrie o que já existe (`DomainException`, `ResponseDTO`, `PagedDataDTO`, `PagedRequestSchema`, `BaseRepository`, `createEnvironment`, `CorrelationContext`).
- `shared/` não recebe regra de negócio de feature: só o que é genuinamente transversal.

## 4. Ordem dentro da classe

1. Propriedades (`private readonly logger`, `environment`, constantes)
2. `constructor` com injeção (`private readonly`)
3. Métodos públicos (no máximo um `execute` em casos de uso)
4. Métodos `protected`
5. Métodos `private` por último, na ordem em que são chamados

Métodos privados assíncronos são sempre `private async`.

## 5. Prefixos de verbo (vocabulário fixo)

| Prefixo                        | Uso                                                              | Exemplo                                                                          |
| ------------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `validate*`                    | lança `DomainException` se inválido, não retorna nada            | `validateRequest`, `validateTransition`                                          |
| `build*`                       | monta e retorna um objeto, sem efeito colateral                  | `buildOptions`, `buildMessagesUrl`, `buildSupervisorNode`                        |
| `save*` / `enqueue*` / `send*` | efeito colateral de escrita                                      | `enqueueTask`, `sendText`                                                        |
| `find*`                        | leitura; `findOneById` lança NOT_FOUND, `findMany` retorna lista | `findOneById`                                                                    |
| `is*` / `has*`                 | retorna boolean                                                  | `isAllowedSender`, `isValidSignature`                                            |
| `map*` / `to*` / `from*`       | conversão de formato                                             | `TaskOrmEntity.fromModel`, `taskOrmEntity.toModel()`, `TaskOutputDTO.fromEntity` |
| `route*`                       | decide o próximo nó de um workflow                               | `routeAfterReview`                                                               |
| `extract*` / `normalize*`      | transformação pura de dados                                      | `extractToolNames`                                                               |

CRUD padrão: `create`, `update`, `findMany`, `findOneById`, `delete`.

## 6. Validar primeiro (guard clauses)

- Valide o payload e a existência das entidades **no início** do método, com retorno/lançamento antecipado. Nada de `if` aninhado.
- Antes de alterar uma entidade, carregue-a com `findOneById` (que já lança NOT_FOUND).
- Invariantes da entidade ficam **na entidade** (`taskEntity.start()` valida a transição), não espalhadas nos casos de uso.

## 7. Variáveis com o nome do tipo

O nome da variável deriva do tipo, em camelCase. Isso torna o código previsível:

```typescript
const taskEntity = await this.taskRepository.findOneById(taskId)   // TaskEntity
const taskOutputDTO = TaskOutputDTO.fromEntity(taskEntity)         // TaskOutputDTO
constructor(private readonly taskRepository: TaskRepositoryPort)   // port → nome sem "Port"
```

Callbacks também têm nome: `.map((allowedNumber) => ...)`, nunca `.map((x) => ...)`.

## 8. Sem números e strings mágicos

- Valores de domínio viram `enum` (`TaskStatusEnum`) ou constante nomeada (`MAX_REVIEW_ROUNDS`, `TASK_QUEUE_NAME`).
- Listas fechadas usam `as const` e o tipo é derivado delas.
- Nunca compare com IDs literais (`typeId === 5`): crie um enum.

## 9. Null safety

- Use `?.` e `??`. Arrays sempre com fallback vazio: `state.reviewVerdict?.issues ?? []`.
- Opcional no domínio é `undefined`; `null` só existe na ORM entity (coluna nullable) e é convertido em `fromModel` / `toModel`.

## 10. Imports

Ordem (o Prettier não reordena; mantenha manualmente):

1. Libs externas e `@nestjs/*`
2. `shared/`
3. Outros módulos (sempre via `index.ts`)
4. Camadas do próprio módulo (domain → application → infrastructure → presentation)

Tipos usados em assinaturas decoradas (parâmetros de controller) precisam de `import type` (exigência de `isolatedModules` + `emitDecoratorMetadata`).

## 11. Tipagem

- Sem `any` em código novo. Use `unknown` e estreite.
- Tipos de dados (formas) usam `type` com sufixo `Type`; contratos com comportamento usam classe abstrata (ports).
- Retorno explícito em todo método público.

## 12. Comentários

- **Por padrão, sem comentários**: nomes de funções, variáveis e tipos explicam o código. Se precisar de comentário para dizer _o que_ um bloco faz, extraia uma função com esse nome.
- **Comente só regra complexa ou não óbvia**, sempre explicando o _porquê_: comportamento de lib/driver (`numeric` volta string no `pg`; `originalUrl` no Fastify), escolha entre fontes de dado (custo de `total_cost_usd`, tokens de `modelUsage`), regra de segurança (não logar input de ferramenta), semântica sutil (`afterCommit` não roda após rollback; `businessRulesFilter` nunca vem do cliente).
- Sem JSDoc descritivo em classes, ports ou DTOs, e sem `@example` no código: exemplos ficam nas rules e skills.
- Nada de comentário que repete o código, nem código comentado. Nada de `console.log`: use `Logger` do Nest com o nome da classe e mensagens estruturadas (ver `08-observability.md`).

## 13. Formatação e commits

- Prettier do projeto: sem ponto e vírgula, aspas simples, trailing comma. Rode `npm run format` antes de commitar.
- Commits no padrão Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`).

## O que não repetir (observado nos projetos de referência)

- Controllers listados em `providers`/`exports` de módulo.
- Blocos de código duplicados que diferem só na fonte do dado (extraia um método parametrizado).
- Entidade de um módulo importando entidades de outros módulos diretamente.
- `console.log` de debug esquecido.

# Arquitetura: Hexagonal + Modular

Este projeto é um monólito modular. Cada **módulo** é uma fatia vertical de negócio (tasks, conversations, contacts, whatsapp, orchestration, agents, knowledge, system) e, dentro dele, o código é organizado em **camadas hexagonais** (ports & adapters).

## Mapa de pastas

```
src/
├── main.ts                         # bootstrap (Fastify, rawBody, contexto transacional)
├── app.module.ts                   # só compõe módulos; nenhuma regra
├── shared/                         # kernel compartilhado — nada de regra de negócio de feature
│   ├── domain/                     # DomainException, ExceptionStatusEnum, BaseEntity<Props>, RepositoryPort<Model, Filter>, FindManyOptionsType
│   ├── application/ports/          # UseCasePort<Input, Output>, UnitOfWorkPort
│   ├── infrastructure/             # createEnvironment, schemas de env, BaseRepository + TypeormFindManyAdapter, TypeormUnitOfWork/TransactionalManager, InfrastructureModule
│   ├── presentation/http/          # ResponseDTO, PagedDataDTO, ErrorResponseDTO, PagedRequestSchema, DomainExceptionFilter
│   ├── observability/              # StructuredLoggerService (JSON), CorrelationContext, RequestContextMiddleware, LogEventEnum
│   └── agent-kit/                  # abstração de agentes (BaseAgent, BaseWorkflow, createAgentNode, AgentRuntimePort)
│                                   # + telemetria de execuções (AgentExecution, AgentExecutionTrackerService)
└── modules/
    └── <modulo>/
        ├── index.ts                # API pública do módulo (única porta de entrada para outros módulos)
        ├── <modulo>.module.ts      # liga ports → adapters
        ├── domain/                 # entidades, enums, tipos, ports (classes abstratas)
        ├── application/            # use-cases, dtos, workflows
        ├── infrastructure/         # adapters de saída: persistence/, queue/, clients externos, schemas de env
        └── presentation/           # adapters de entrada: http/ (controllers, schemas, guards, mappers)
```

Os módulos `tasks`, `conversations`, `contacts`, `whatsapp`, `orchestration`, `agents` e `system` (restart do app via `scripts/restart.sh` + pm2) já existem como esqueleto de pastas (`.gitkeep`). Para preencher um módulo use a skill `new-module`; os exemplos de código destas rules (`TaskEntity`, `CreateTaskUseCase`...) mostram a forma esperada.

## Camadas e regra de dependência

As dependências apontam **sempre para dentro**: `presentation → application → domain` e `infrastructure → application/domain`. Nunca o contrário.

| Camada | Responsabilidade | Pode importar | Não pode importar |
|---|---|---|---|
| **domain** | Entidades com invariantes, enums, tipos, **ports** (contratos) | `shared/domain` | Nest, TypeORM, BullMQ, Joi, SDKs, qualquer outra camada |
| **application** | Casos de uso (orquestram domínio + ports), DTOs de entrada/saída, workflows de agentes | `domain`, `shared/application`, `shared/agent-kit/application`, `shared/observability` (`CorrelationContext`, `LogEventEnum`, `LogFieldsType`), `@nestjs/common` (só `@Injectable`, `Logger`) | `infrastructure`, `presentation`, TypeORM, clients HTTP |
| **infrastructure** | Adapters que **implementam** ports: repositórios TypeORM, filas BullMQ, clients de APIs (WhatsApp, Claude) | tudo acima + libs externas | `presentation` |
| **presentation** | Adapters de entrada: controllers HTTP, webhooks, guards, schemas de validação, mappers de payload | `application`, `shared/presentation` | `infrastructure` (exceto schemas de env), repositórios |

Exceções aceitas e explícitas:
- Workflows (`application/workflows/*.workflow.ts` e `*.state.ts`) importam `@langchain/langgraph`: o grafo é a própria regra de orquestração.
- `@anthropic-ai/claude-agent-sdk` só é importado em `shared/agent-kit/infrastructure/claude-agent-sdk.runtime.ts`.
- `zod` é aceito no `agent-kit` e em `modules/agents` só para schemas de saída estruturada e de input de ferramentas: é a linguagem de schema do próprio SDK e dá o tipo TS por inferência. Validação HTTP e de env continua em Joi.
- No `agent-kit`, os ports ficam em `application/ports/` (`AgentRuntimePort`, `AgentExecutionRepositoryPort`). Mantenha esse local para novos ports do kit.

## Ports

- Port = **classe abstrata** em `domain/ports/` (ex: `TaskRepositoryPort`, `TaskQueuePort`, `WhatsAppMessengerPort`). Classe abstrata funciona como token de injeção do Nest, sem `@Inject()` nem `Symbol`.
- Adapter = classe em `infrastructure/` que `extends`/`implements` o port. O nome diz a tecnologia: `TaskTypeormRepository`, `TaskQueueBullmqAdapter`, `WhatsAppCloudApiMessengerAdapter`.
- A ligação acontece só no `<modulo>.module.ts`: `{ provide: TaskRepositoryPort, useClass: TaskTypeormRepository }`.
- Casos de uso dependem do **port**, nunca do adapter.

## Módulos (modular)

- Um módulo por capacidade de negócio. Nada de módulo "por camada" nem `SharedModule` genérico.
- Comunicação entre módulos **somente** pelo `index.ts` do outro módulo, que exporta: o `XxxModule`, os casos de uso públicos, DTOs de saída, enums e constantes necessárias.
  - ✅ `import { CreateTaskUseCase } from '../../../tasks/index.js'`
  - ❌ `import { TaskTypeormRepository } from '../../../tasks/infrastructure/persistence/task.typeorm.repository.js'`
- Um módulo consome outro via **caso de uso** exportado, não via repositório/port interno.
- Quando um módulo precisa de algo de outro mas a direção da dependência ficaria invertida, crie um port no módulo consumidor e um adapter que chama o caso de uso do outro (ex: `TaskNotifierPort` em orchestration → `ChannelTaskNotifierAdapter` usa `SendWhatsAppMessageUseCase`).
- Sem `@Global()` em módulos de feature. `InfrastructureModule.register()` é o único módulo global (kernel), registrado uma vez no `AppModule`: exporta `TransactionalManager`, `UnitOfWorkPort` e o logger.
- `exports` só do que outro módulo injeta.

## Fluxo do sistema

```
WhatsApp                                (whatsapp/infrastructure → ReceiveWhatsAppMessageUseCase)
  áudio (após a allowlist)              → TranscribeAudioUseCase (transcription, local: ffmpeg + whisper.cpp) → texto segue no mesmo HandleConversationMessageUseCase;
                                          falha → aviso fixo ao remetente, sem chamar o agente
  → HandleConversationMessageUseCase    (conversations/application) → histórico + ConversationalAgent
       reply / propose_plan / discard_plan → responde e guarda o plano em discussão
       execute (plano aprovado)            → CreateTaskUseCase com o pedido consolidado
       consult                             → StudyGuideAgent ou MastersAdvisorAgent pesquisa em library/ e responde na hora
       machine                             → OwnerMachineService (machine) → Hermes executa e responde na hora
       restart                             → ReceiveWhatsAppMessageUseCase responde e chama RestartApplicationUseCase (system → scripts/restart.sh → pm2)
  dono com sessão de dev aberta           → DevSessionService (dev-sessions) → DevSessionRuntimePort; não passa pelo James
WhatsApp connection 'open' (1ª do processo) → SendStartupAnnouncementUseCase (aviso "on-line")
POST /tasks                             (tasks/presentation) → CreateTaskUseCase
  → TaskQueuePort.enqueue → TaskExecutionProcessor (orchestration/infrastructure, BullMQ)
  → ExecuteTaskUseCase → TaskExecutionWorkflow: Supervisor → Developer → Reviewer ⟲ Developer → Documentation → Finalizer
  → CompleteTaskUseCase + TaskNotifierPort (envia no canal de origem e grava no histórico via RecordAssistantMessageUseCase)
  → TaskNotifierPort.notifyDocument por anexo do Developer (qualquer arquivo pedido explicitamente: imagem/vídeo/áudio vão como mídia, o resto como documento; SendWhatsAppDocumentUseCase, em ordem, após a mensagem final;
                                          recipientPhone opcional = outro contato, validado no SendWhatsAppDocumentUseCase: dono + onWhatsApp; não-dono recusado (protegido via WHATSAPP_PROTECTED_PHONES ou não-dono))
  → TaskNotifierPort.notifyMessage por mensagem do Developer (texto a outro número, SendWhatsAppMessageUseCase com recipientPhone, mesmas regras do WhatsAppRecipientAuthorizerService;
                                          em ordem, após a mensagem final e antes dos anexos; fora do histórico; falha → task.message.failed sem derrubar a task)
```

## ESM

O projeto é ESM (`"type": "module"`): todo import relativo termina em `.js`, mesmo apontando para `.ts`. Não existe `__dirname` (use `import.meta.dirname`).

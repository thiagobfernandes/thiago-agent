# Nomenclatura de arquivos e classes

Arquivos em `kebab-case` com sufixo de papel. Classes em `PascalCase` com o mesmo sufixo.

| Papel | Arquivo | Classe | Camada |
|---|---|---|---|
| Entidade de domínio | `task.entity.ts` | `TaskEntity` | domain/entities |
| Enum | `task-status.enum.ts` | `TaskStatusEnum` | domain/enums |
| Tipo | `task-notification.type.ts` | `TaskNotificationType` | domain/types |
| Port | `task.repository.port.ts`, `task-queue.port.ts` | `TaskRepositoryPort`, `TaskQueuePort` | domain/ports |
| Caso de uso | `create-task.use-case.ts` | `CreateTaskUseCase` | application/use-cases |
| Serviço de aplicação transversal (usado por vários fluxos, não é uma operação de negócio) | `agent-execution-tracker.service.ts` | `AgentExecutionTrackerService` | application/services |
| DTO de entrada | `create-task.dto.ts` | `CreateTaskDTO` (type) | application/dtos |
| DTO de saída | `task-output.dto.ts` | `TaskOutputDTO` (classe com `static fromEntity`) | application/dtos |
| Workflow | `task-execution.workflow.ts` | `TaskExecutionWorkflow` | application/workflows |
| Estado de workflow | `task-execution.state.ts` | `TaskExecutionState` + `TaskExecutionStateType` | application/workflows |
| ORM entity (com `static fromModel` / `toModel`) | `task.orm-entity.ts` | `TaskOrmEntity` | infrastructure/persistence |
| Tipo de filtro de consulta | `task-filter.type.ts` | `TaskFilterType` | domain/types (ou domain/) |
| Repositório (adapter) | `task.typeorm.repository.ts` | `TaskTypeormRepository` | infrastructure/persistence |
| Adapter externo | `whatsapp-cloud-api.messenger.adapter.ts` | `WhatsAppCloudApiMessengerAdapter` | infrastructure |
| Worker de fila | `task-execution.processor.ts` | `TaskExecutionProcessor` | infrastructure/queue |
| Constantes | `task-queue.constant.ts` | `TASK_QUEUE_NAME` (UPPER_SNAKE) | onde forem usadas |
| Transformer de coluna | `numeric-column.transformer.ts` | `NumericColumnTransformer` | infrastructure/database |
| Middleware | `request-context.middleware.ts` | `RequestContextMiddleware` | presentation/http ou observability/http |
| Schema de env | `whatsapp-environment.schema.ts` | `WhatsAppEnvironmentSchema` + `WhatsAppEnvironmentType` | infrastructure |
| Controller | `task.controller.ts` | `TaskController` | presentation/http |
| Schema HTTP | `schemas/task.schema.ts` | `TaskSchema` (static readonly Joi) | presentation/http |
| Guard | `guards/whatsapp-signature.guard.ts` | `WhatsAppSignatureGuard` | presentation/http |
| Mapper de payload | `mappers/whatsapp-webhook.mapper.ts` | `WhatsAppWebhookMapper` | presentation/http |
| Agente | `developer/developer.agent.ts` | `DeveloperAgent` | modules/agents |
| Definição de agente | `developer/developer.definition.ts` | `DeveloperDefinition` | modules/agents |
| Tipos de agente | `developer/developer.types.ts` | `DeveloperInputType`, `DeveloperOutputType` | modules/agents |
| Módulo | `tasks.module.ts` | `TasksModule` | raiz do módulo |
| Teste | `create-task.use-case.spec.ts` | — | ao lado do arquivo testado |

Tabelas no plural em `snake_case` (`agent_executions`); índices nomeados `idx_<tabela>_<colunas>`.

Sufixo `DTO` sempre em maiúsculas (`TaskOutputDTO`, `ResponseDTO`), como no código de referência.

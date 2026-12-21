# Observabilidade: logs, rastreabilidade e telemetria de agentes

Estrutura integrada ao kernel (`src/shared/observability/` e `src/shared/agent-kit/`), inspirada no `Logger` estático (`startRoute`/`finishRoute`/`startJob`/`finishJob`, `infer`), no `LoggerMiddleware` e no `GenericAuditSubscriber` do innocenti-architecture.

## Peças

| Peça | Arquivo | Papel |
|---|---|---|
| `StructuredLoggerService` | `observability/logger/structured-logger.service.ts` | `LoggerService` do Nest: toda chamada a `Logger` sai como **uma linha de texto** (stdout; error/fatal em stderr). Registrado com `app.useLogger` + `bufferLogs` no `main.ts` |
| `LogLineFormatter` | `observability/logger/log-line.formatter.ts` | Monta a linha: informações entre `[]`, mensagem por último na cor do nível, stack indentado abaixo |
| `LogEventEnum` | `observability/logger/log-event.enum.ts` | Vocabulário fechado de eventos (`agent.execution.started`, `http.request.finished`, `job.failed`...) |
| `LogFieldsType` | `observability/logger/log-fields.type.ts` | Campos padrão: event, message, taskId, sessionId, executionId, agentId, agentRole, provider, model, status, durationMs, error |
| `CorrelationContext` | `observability/context/correlation-context.ts` | `AsyncLocalStorage`: requestId, jobId, taskId, executionId, sessionId, agentId, agentRole entram **automaticamente** em todo log do fluxo |
| `RequestContextMiddleware` | `observability/http/request-context.middleware.ts` | Abre o contexto por requisição (`x-request-id` recebido ou gerado), loga início e fim com status e duração (5xx error, 4xx warn) |
| `LogSanitizer` | `observability/logger/log-sanitizer.ts` | Redige chaves sensíveis, limita profundidade e tamanho, serializa erros |
| `AgentExecutionTrackerService` | `agent-kit/application/services/agent-execution-tracker.service.ts` | Ciclo de vida de cada execução de agente: persiste (`agent_executions` + `agent_execution_events`) e loga |

## Formato da linha

```
[2026-12-16 14:12:00.123] [INFO ] [RequestContextMiddleware] [requestId=3f2a9c1e] <-- GET /tasks 200 34ms
[2026-12-16 14:12:01.004] [WARN ] [AgentExecutionTrackerService] [requestId=3f2a9c1e] [taskId=…] [attempt=1] [errorStatus=529] agent.api_retry
[2026-12-16 14:12:02.410] [ERROR] [TaskExecutionProcessor] [jobId=42] [taskId=…] [durationMs=12] job.failed - Error: queue down
    Error: queue down
    at …
```

- Ordem: horário, nível, contexto (classe), campos de correlação (requestId, jobId, taskId, executionId, sessionId, agentId, agentRole), demais campos, mensagem.
- Cores: horário cinza, nível e **mensagem na cor do nível** (info verde, warn amarelo, error vermelho, debug magenta, verbose ciano), contexto azul, campos ciano, stack cinza.
- `LOG_COLORS`: `auto` (só quando a saída é um terminal), `always` (ex: `docker compose logs`, que não é TTY), `never`.
- Mensagem: `message` quando informado; senão, o `event`. Campos `undefined`/vazios não aparecem; objetos viram JSON compacto dentro do `[]`.
- HTTP: `--> METHOD /path` no início e `<-- METHOD /path STATUS DURAÇÃOms` no fim.

## Como logar

```typescript
private readonly logger = new Logger(ExecuteTaskUseCase.name)

this.logger.log({ event: LogEventEnum.JOB_STARTED, message: 'task execution started' })
this.logger.error({ event: LogEventEnum.JOB_FAILED, error })   // error é serializado
```

- Sempre `Logger` do Nest com o nome da classe, passando um objeto com `event` e, quando ajudar a leitura, `message` curta (`'whatsapp connected'`). Os outros campos viram `[campo=valor]`. String solta também é aceita.
- Novo tipo de evento → adicione ao `LogEventEnum` (nunca string literal).
- Não repita no log o que o `CorrelationContext` já injeta (taskId, executionId...).
- Nível: falha esperada (4xx, regra violada) = `warn`; falha inesperada (5xx, dependência) = `error` — mesmo critério do `Logger.infer` do innocenti. `LOG_LEVEL` filtra a saída.

## Contexto de execução

- HTTP: aberto pelo middleware.
- Jobs (processor BullMQ): abra no início do `process`:

```typescript
async process(job: Job<TaskJobDataType>): Promise<void> {
  return CorrelationContext.run({ jobId: job.id, taskId: job.data.taskId }, () => this.executeJob(job))
}
```

  e logue `JOB_STARTED` / `JOB_FINISHED` (com durationMs) / `JOB_FAILED`.
- Agentes: o `ClaudeAgentSdkRuntime` abre um contexto filho com executionId/agentId/agentRole e adiciona o sessionId quando o SDK o informa. `CorrelationContext.run` mescla com o contexto pai.

## Telemetria de agentes (automática)

Nenhum agente ou workflow precisa de código de telemetria: o runtime chama o tracker. O workflow só repassa `taskId` no `mapContext`.

| Dado | Origem no SDK |
|---|---|
| sessionId, modelo efetivo | `system/init` |
| ferramentas solicitadas (só o nome; em `Skill`, também o nome da skill) | blocos `tool_use` das mensagens `assistant` |
| novas tentativas da API | `system/api_retry` |
| custo (USD, estimado) | `result.total_cost_usd` |
| tokens (input, output, cache read, cache creation) | soma de `result.modelUsage` (fallback `result.usage`) |
| duração, duração de API, turnos | `result.duration_ms`, `duration_api_ms`, `num_turns` |
| status e erro | `result.subtype` + `result.errors`; exceção do stream = falha sem métricas |

Persistência:
- `agent_executions`: uma linha por execução (estado atual e métricas). Índices: task_id, session_id, (agent_id, started_at), started_at. Consulta via `AgentExecutionRepositoryPort.findMany` com `AgentExecutionFilterType`.
- `agent_execution_events`: linha do tempo append-only (started, session_initialized, tool_requested, api_retry, completed, failed). Duas tabelas porque a execução é consultada/agregada (custo por task) e os eventos são histórico de diagnóstico com cardinalidade variável.
- **Best-effort**: falha ao gravar telemetria loga `telemetry.persistence.failed` e **não** interrompe o agente (`persistSafely`).
- Um novo `AgentRuntimePort` (outro motor) deve chamar o tracker do mesmo jeito.

## O que nunca logar nem persistir

- Prompts completos, system prompts, respostas/saídas do agente, conteúdo de mensagens do usuário, inputs de ferramentas.
- Credenciais, tokens, cookies, headers de autorização, query strings (o middleware loga só o path).
- O `LogSanitizer` redige chaves conhecidas (`prompt`, `content`, `text`, `body`, `output`, `token`, `apiKey`, `password`, `secret`...), mas ele é a rede de segurança: **não passe** esses dados ao logger.

## Por que middleware e não interceptor

O middleware roda antes de guards/pipes e enxerga também requisições rejeitadas (401, 400 de validação) e o tempo total; o interceptor só vê o que chega ao handler. Ele substitui o `LoggerMiddleware` do innocenti, agora com contexto de correlação.

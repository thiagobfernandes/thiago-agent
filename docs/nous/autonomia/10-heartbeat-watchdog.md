# Sinal de vida e vigia

**Presença** e **avanço** são colunas separadas em `agent_executions`:

- `last_heartbeat_at`: a cada 30 s enquanto o processo mantém o agente aberto.
- `last_progress_at`: quando chega mensagem do modelo, no máximo uma gravação a cada 15 s. Nova tentativa de API não conta.

Agente preso continua com sinal de vida e sem avanço. Falha ao gravar o sinal não derruba o agente.

O vigia (`ExecutionWatchdogService`) roda na subida e a cada 30 s, sem modelo. Sem sinal por 3 min, marca o registro do agente como interrompido, com custo desconhecido.

| Variável | Padrão |
|---|---|
| `EXECUTION_WATCHDOG_ENABLED` | `true` |
| `EXECUTION_WATCHDOG_RECOVERY_ENABLED` | `true` (`false` só observa e avisa) |
| `EXECUTION_WATCHDOG_INTERVAL_MS` | 30000 |
| `EXECUTION_WATCHDOG_QUEUE_GRACE_MS` | 180000 |
| `EXECUTION_WATCHDOG_HEARTBEAT_STALE_MS` | 180000 |
| `EXECUTION_WATCHDOG_NO_PROGRESS_MS` | 1200000 |
| `EXECUTION_WATCHDOG_NO_PROGRESS_MINUTES_BY_ROLE` | `developer=30` |
| `EXECUTION_WATCHDOG_MAX_RECOVERIES` | 3 |
| `EXECUTION_WATCHDOG_MAX_AGE_HOURS` | 24 |

Limite conhecido: comando longo não registra avanço enquanto roda. Por isso o vigia avisa e não interrompe.

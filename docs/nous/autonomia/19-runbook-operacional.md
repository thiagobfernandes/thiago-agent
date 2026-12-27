# Operação

## Subir esta versão (só com autorização do dono)

O app roda hoje por `nest start` num terminal, na porta 3000, a partir da pasta principal. Fora do pm2, `restart` e `sobe` são recusados.

1. Enviar a branch, abrir o PR e fazer o merge.
2. Conferir que nenhum agente está rodando: `SELECT id, agent_role FROM agent_executions WHERE status = 'RUNNING'`.
3. Backup: `docker exec thiago-agent-postgres-1 pg_dump -U postgres -Fc thiago_agent > nous-antes.dump`.
4. Encerrar o app no terminal (Ctrl+C) e rodar `git pull` na pasta principal.
5. `./scripts/restart.sh --port 3000`: compila, sobe no pm2 e só diz `OK` com o app respondendo. As tabelas entram pelo `synchronize`.
6. Conferir: `saúde do sistema` no WhatsApp e `npx pm2 logs thiago-agent`.

O esperado logo depois é um aviso pedindo para reenviar a resposta da NOUS-045.

## Configurar

Variáveis em `.env.example`, blocos do vigia e do Argos. Sem elas valem os padrões: vigia ligado, Argos desligado.

## Diagnosticar

| Sintoma | Verificar |
|---|---|
| tarefa parada | `Mostrar diagnóstico da <código>` |
| "travada" que não anda | `O que você resolveu sem minha intervenção?`; depois de 3 vezes o vigia para |
| "fila: indisponível" | Redis |
| "esperando o Trello" | última entrega do cartão na outbox |
| Argos calado | `ARGOS_MODE`, limites e log `argos.review.failed` |

## Voltar atrás

- Só o vigia: `EXECUTION_WATCHDOG_ENABLED=false`. Só a recuperação: `EXECUTION_WATCHDOG_RECOVERY_ENABLED=false`. Só o Argos: `ARGOS_MODE=OFF`. Reinicie depois.
- Tudo: reverter o merge e rodar `./scripts/restart.sh --port 3000`. **Atenção:** o `synchronize` da versão antiga remove as colunas que ela não conhece em `agent_executions` (só sinais de vida). As tabelas novas ficam. Se houver linha com papel `argos`, a volta do enum falha; apague essas linhas antes ou restaure o backup.

A volta completa não foi ensaiada.

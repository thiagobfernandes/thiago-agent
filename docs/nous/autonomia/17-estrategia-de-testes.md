# Testes

| Nível | Como |
|---|---|
| Unidade e cenário | `npm test`, sem rede e sem modelo |
| Integração | `TEST_DATABASE_URL=postgres://… npx vitest run src/modules/execution-health/infrastructure` (banco descartável: **apaga o esquema**) |
| Instância isolada | `scripts/restart-test-instance.sh` |

## Regressão NOUS-045 (dados sintéticos)

| # | Comprovação | Onde |
|---|---|---|
| 1 a 5 | persistida, em espera, identificada, vinculada, retomada uma vez (duas perguntas A/B) | human-decisions.spec |
| 5 | resposta entra na fila com a tarefa já em desenvolvimento | project-management.spec |
| 6 | resposta igual à fonte oficial | operational-queries.spec |
| 7 | Argos acusa resposta insuficiente | argos.service.spec |
| 8 | situação da tarefa não vale como atividade | diagnosis-text.builder.spec, execution-watchdog.service.spec |
| 9 | histórico íntegro após reinício | human-decisions.spec, instância isolada |
| 10 | falta de informação explícita | diagnosis-text.builder.spec |

A regressão está distribuída nesses arquivos; não há um teste único de ponta a ponta com todos os itens.

## Itens obrigatórios sem teste novo específico

- Rate limit e worktree existente: cobertos só pelos testes que já existiam.
- "Pergunta expirada": não se aplica, pergunta não expira por tempo.
- Saída inválida do Argos: o runtime recusa (teste existente) e o serviço trata como falha do provedor.
- Decisão desnecessária pedida pelo modelo: não há teste de qualidade com modelo real.
- Resposta de outra conta: coberta como resposta de quem não é o dono.

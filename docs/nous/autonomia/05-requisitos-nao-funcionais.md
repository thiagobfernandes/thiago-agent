# Requisitos não funcionais

| RNF | Requisito | Como é atendido | Medição |
|---|---|---|---|
| 001 | Idempotência | chaves únicas em outbox, `human_decisions`, `execution_recoveries` e `argos_reviews` | duas gravações concorrentes resultam em uma |
| 002 | Consistência das transições | transições na entidade; `claimAnswer` com `UPDATE` condicional | teste concorrente no Postgres |
| 003 | Recuperabilidade | vigia, outbox e journal | `kill -9` na instância isolada, volta sozinha |
| 004 | Isolamento | escopo da conversa e conta | argos.service.spec e testes de escopo existentes |
| 005 | Observabilidade | eventos `execution.*` e `argos.*` | logs da instância isolada |
| 006 | Rastreabilidade | decisão liga pergunta, mensagem e execução | integração |
| 007 | Compatibilidade | colunas novas anuláveis; suíte anterior mantida | esquema de produção migrado sem erro |
| 008 | Baixo consumo de tokens | consultas e vigia sem modelo | James não é chamado em operational-queries.spec |
| 009 | Controle de custos | limites do Argos | argos.service.spec |
| 010 | Independência de provedor | `ReviewProviderPort` | dublê troca o provedor |
| 011 | Sem segundo modelo obrigatório | padrão `deterministic` | argos.service.spec |
| 012 | Menor privilégio | `applyPolicy` tira ferramentas do Argos | argos-policy.spec |
| 013 | Instruções maliciosas | evidência marcada como dado; saída validada | argos.service.spec (ordem disfarçada) |
| 014 | Testabilidade | ports e relógio por parâmetro | suíte |
| 015 | Manutenibilidade | regras do projeto, lint | lint sem aviso |
| 016 | Limites por configuração | `EXECUTION_WATCHDOG_*`, `ARGOS_*` | esquemas Joi |
| 017 | Rollback seguro | mudanças aditivas | procedimento em 19; **não ensaiado** |
| 018 | Sem loops | rodadas e tentativas limitadas | argos.service.spec, execution-watchdog.service.spec |
| 019 | Concorrência | registro único na mesma transação | integração |
| 020 | Degradado sem provedor | circuito e volta às regras | argos.service.spec |

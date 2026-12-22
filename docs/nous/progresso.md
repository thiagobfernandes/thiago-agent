# NOUS · Progresso do roadmap de evolução

Checklist do roadmap (arquivo local `NOUS-Roadmap-Claude-Code.md`, fora do Git porque cita clientes). Estados: **concluída**, **já atendida**, **parcial**, **bloqueada**, **adiada por critério**, **pendente**. Só os dois primeiros marcam o checkbox.

Para não confundir com os códigos de demanda do projeto NOUS no Trello, commits e cartões citam as tarefas do roadmap como `RM-xxx`.

| Tarefa | Estado | Evidência / observação |
|---|---|---|
| [x] RM-001 Linha de base | concluída (21/12/2026) | [`linha-de-base.md`](linha-de-base.md). Branch `docs/nous-001-linha-de-base` |
| [x] RM-002 Cenários reproduzíveis | concluída (21/12/2026) | [`cenarios.md`](cenarios.md): 22 atendidos, 8 falhas conhecidas, 11 pendentes. Suíte sem `.env`. Eval real preparado, não executado |
| [x] RM-003 Fallback para desenvolvimento | concluída (21/12/2026) | `TaskManager.classify` sem fallback permissivo; pergunta quando não há operação; legado sem tipo bloqueia; hook nega escrita em leitura. C07, C16 atendidos (o teste que estava rotulado como C14 cobre código inexistente; o C14 do anexo fica em RM-007). Validado só com mocks |
| [x] RM-004 Isolamento de contas | concluída (22/12/2026) | Escopo local antes do prompt; James na conta de trabalho em projeto profissional; histórico, plano e lista de projetos filtrados; sem fallback pessoal. Substitui "o dono vê o histórico inteiro" ([decisões](decisoes.md#rm-004)). C11, C19 (James), C30 atendidos. Validado só com mocks |
| [x] RM-005 Entrada e efeitos repetíveis | concluída (22/12/2026) | Dedupe por evento do canal (`inbound_events`, reserva atômica, retomada após queda, reenvio da resposta sem decidir de novo). C10, C20, C21 atendidos. SQL validado num Postgres descartável; o resto com mocks ([decisões](decisoes.md#rm-005)) |
| **Saída da fase 1** | apresentada (22/12/2026) | [`saida-fase-1.md`](saida-fase-1.md): repetição e conta de trabalho atendidas; ambiguidade **parcial** (C29 → RM-013). Recomendação: não ativar em produção antes de resolver C29 |
| [x] RM-006 Vínculo conversa/demanda/revisão | concluída (22/12/2026) | `plan_revisions` append-only liga solicitante, demanda e revisão; resumo depois da aprovação, escolha entre dois planos, aprovação anterior à revisão recusada; legado sem revisão segue como antes. C15, C18, C22 atendidos. SQL e migração validados num Postgres descartável; o resto com mocks ([decisões](decisoes.md#rm-006)) |
| [x] RM-007 Referências e complementos sem criar tarefas | concluída (22/12/2026) | Alvo por código → plano pendente → última revisão; pergunta, nota, ajuste, retirada e pedido novo separados; ajuste antes da aprovação revisa a mesma demanda (mesmo código e cartão); durante a execução, retirada de repositório bloqueia o próximo efeito e ajuste fica anotado. C13, C14, C23 atendidos (C15, C18, C22 em RM-006; C06 fica com RM-010). Migração validada num Postgres descartável; o resto com mocks ([decisões](decisoes.md#rm-007)) |
| [x] RM-008 Planejamento profissional na conta de trabalho | concluída (22/12/2026) | Sem plano local genérico quando a conta de trabalho falha: bloqueio com causa verificável e pedido guardado. Caso reproduzido com dados fictícios (título = primeira frase, critério e checklist genéricos). Ferramentas do Atlas já eram só leitura. `maxTurns: 2` **não medido** (exige execução paga). C04, C07, C11, C19 atendidos. Validado só com mocks ([decisões](decisoes.md#rm-008)) |
| [x] RM-009 Plano estruturado e critérios de aceite | concluída (22/12/2026) | Contrato do Atlas com repositórios, fora do escopo, hipóteses, motivo da complexidade e custo (null = desconhecido); validação no backend (repositório fora do escopo, tarefa de escrita em leitura, critério não verificável, checklist vazio) com uma correção do modelo e depois recusa controlada; WhatsApp com o essencial e cartão com revisão, escopo, riscos e hipóteses pelo mesmo número de revisão. C04, C07, C16, C24 atendidos. Postgres descartável para `plan_revisions.details`; o resto com mocks ([decisões](decisoes.md#rm-009)) |
| [x] RM-010 Estado real para o James | concluída (22/12/2026) | Projeção das demandas visíveis no escopo (código citado e foco primeiro, até 8) com estado, revisão, último evento, bloqueio, próxima ação e situação do cartão (id gravado + última entrega da outbox: criado, pendente, falhou, desconhecido); o James recebe como "Estado confirmado" e responde andamento por ela. C03, C06, C15, C25, C30 atendidos; saída da fase 2 em [saida-fase-2.md](saida-fase-2.md). Consulta da outbox validada num Postgres descartável; o resto com mocks ([decisões](decisoes.md#rm-010)) |
| [ ] RM-011 Contrato de intenção e personalidade | parcial (PR #7) | Personalidade separada; sem saída estruturada `intent` |
| [ ] RM-012 Roteamento centralizado | pendente | |
| [ ] RM-013 Aprovação vinculada à versão | pendente | PR #7 conflita com C29 (linha de base 6.2) |
| [ ] RM-014 Cancelamento e retomada | parcial (PR #7, mocks) | Sem parada de execução em andamento |
| [ ] RM-015 Mensagens WhatsApp e Slack | parcial (PR #7, mocks) | |
| [ ] RM-016 Primeira versão utilizável | pendente | |
| [ ] RM-017 a RM-030 | pendente | |

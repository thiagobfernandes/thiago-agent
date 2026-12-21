# NOUS · Estado da arquitetura em 21/12/2026

A primeira versão já liga planejamento, aprovação e execução no código. Falta demonstrar uma demanda completa com banco, fila e canais reais. A única operação do Trello confirmada na conta do proprietário foi a leitura de um workspace e do quadro “Meu quadro do Trello”. A criação dos cinco quadros e dos dez cartões iniciais foi simulada.

## Como uma demanda percorre o sistema

1. [WhatsApp](../src/modules/whatsapp/application/use-cases/receive-whatsapp-message.use-case.ts) verifica o remetente. O [fluxo de conversa do James](../src/modules/conversations/application/use-cases/handle-conversation-message.use-case.ts) consulta Atlas antes de acionar o atendimento genérico. Essa decisão não exige uma segunda chamada de IA.
2. [Atlas](../src/modules/project-management/application/services/atlas.service.ts) resolve o projeto por contexto, catálogo e MCP, consulta dados locais ou pede um plano estruturado ao modelo. A proposta fica aguardando aprovação. O dono pode ajustar a proposta e confirmar em conversa direta com “pode seguir” logo após o plano ou com “aprovo” e o código raiz. O projeto das skills internas vem de `PROJECT_ASSISTANT_SLUG`.
3. [ProjectExecutionService](../src/modules/project-management/application/services/project-execution.service.ts) bloqueia as linhas da demanda durante a aprovação e cria uma Task técnica para cada item liberado. Atribuição gerencial e execução técnica são distintas. O agente indicado no cartão não escolhe o primeiro nó do grafo.
4. O outbox do Trello confirma o vínculo e libera a fila técnica. O worker verifica novamente o cartão antes de iniciar e só então avisa o dono pelo código da tarefa. A [regra de desenvolvimento](gestao-projetos.md#execução-de-desenvolvimento-e-trello) também cobre API e James.
5. [LangGraph](../src/modules/orchestration/application/workflows/task-execution.workflow.ts) começa no Supervisor. Developer pode devolver uma dúvida ao Supervisor uma vez. Pesquisa ou texto sem arquivos alterados seguem ao Finalizer. Código passa pelo Reviewer. Aprovação libera Documentation. A terceira reprovação pula Documentation, encaminha as pendências ao Finalizer e bloqueia a tarefa gerencial.
6. [O rastreador](../src/modules/project-management/application/services/project-task-tracker.service.ts) registra transições e mensagens. O [outbox](../src/shared/outbox/) guarda entregas pendentes. A conclusão libera dependências. O webhook do Trello registra atividade externa sem autorizar execução.

O [guia operacional](gestao-projetos.md#componentes) contém diagramas de componentes, comunicação, sequência e dados, além dos arquivos, comandos e opções de configuração.

## Comparação com as 25 seções do pedido

“Implementado” indica que existe um caminho no código. “Parcial” indica que falta comportamento solicitado. “A validar” indica que a comprovação depende do ambiente real. As linhas de diagnóstico e planejamento descrevem o processo.

| Seção | Estado | Evidência e limites |
|---|---|---|
| 1. Plataforma | Parcial | NestJS reúne projetos, agentes e integrações. A entrega completa ainda precisa de homologação. |
| 2. Diagnóstico | Documentado | Reutiliza agent-kit, conversas, Task, telemetria e grafo técnico. As regras de arquitetura ficam em [.claude/rules](../.claude/rules/). |
| 3. Hierarquia | Implementado | James, Atlas e a cadeia técnica estão integrados. Learning Path Architect, Study Guide e Masters Advisor foram preservados. Especialistas futuros ficaram fora desta etapa. |
| 4. Atlas | Implementado | [BaseAgent, Zod e prompts](../src/modules/agents/project-manager/) com [oito guias](../knowledge/project-management/). Há modelos configuráveis por modo. Status e relatórios simples usam dados locais. |
| 5. Módulo de projetos | Implementado | [Domínio, aplicação, infraestrutura e apresentação](../src/modules/project-management/). ProjectTask agrupa execuções Task. Dependências e checklist usam JSONB. |
| 6. Múltiplos projetos | A validar | [Catálogo dinâmico](../projects.example.json) com cinco exemplos. Conferir contas, categorias, caminhos e cadastro real antes da execução. |
| 7. Trello REST e MCP | A validar | Leitura de workspace e quadros confirmada. REST implementa escrita. O MCP interno do Claude expõe listas, cartões e etiquetas para consulta no quadro selecionado. |
| 8. Provisionamento | A validar | Prévia, bootstrap e reconciliação disponíveis. Simulação de 5 quadros, 45 listas e 95 etiquetas. Segunda execução sem novas criações no teste. |
| 9. Cartões | Parcial | Código, descrição, critérios, dependências, checklist e etiquetas. Prazos, comentários e etiqueta por etapa implementados. A sincronização recupera etapas rápidas e ciclos de revisão por versão. Falta homologação conectada. |
| 10. Slack | A validar | Web API, Socket Mode e saída opcional. Sem ensaio conectado. |
| 11. Canais | A validar | Provisionamento e canais privados profissionais previstos. Vínculos reais pendentes. |
| 12. Identidade | A validar | Identidade lógica e uma thread por tarefa. Uma queda entre publicar e salvar o primeiro identificador pode duplicar a mensagem. |
| 13. Comunicação | Parcial | Mensagens e resumos técnicos persistidos. O proprietário consulta `histórico NOUS-001` no WhatsApp. A colaboração técnica usa o grafo. Não há consumo autônomo durável por agente após reinício. |
| 14. Fluxo completo | A validar | Há testes por etapa. Falta acompanhar um único código do pedido até a entrega pelos canais reais. |
| 15. Custos e limites | Parcial | Há limites de revisão, mensagens, concorrência e orçamento. Tempo e consumo são conferidos entre etapas. Uma chamada em curso pode ultrapassar o limite. |
| 16. Slack bidirecional | Parcial | Menções autorizadas consultam dados e o dono pode propor planos. Aprovação exclusiva pelo WhatsApp. Falta responder em detalhe sobre o motivo de uma reprovação. |
| 17. tbfernandes | Parcial | [33 contratos inspecionados](tbfernandes-tools.md). O adapter usa list_tasks, create_task e change_task_status. Falta validar transporte e escrita reais. O ID do marco é local. |
| 18. Fontes de verdade | Implementado | PostgreSQL controla o estado. Trello espelha o Kanban, Slack comunica, tbfernandes acompanha a demanda e WhatsApp recebe decisões. |
| 19. Persistência | A validar | [Cinco migrations](../src/modules/project-management/infrastructure/persistence/migrations/), deduplicação e outbox. Testar no PostgreSQL e Redis reais. O diário de etapas concluídas fica em workflow_steps para demandas de projeto. |
| 20. Relatórios | Parcial | [Agendador BullMQ](../src/modules/orchestration/infrastructure/queue/project-report.processor.ts) com daily, semanal e bloqueios desligados por padrão. Consultas cobrem 1, 7 ou 30 dias. Faltam intervalos arbitrários e análise de capacidade. |
| 21. Ambiente | Implementado | Joi e [.env.example](../.env.example). Inicialização com integrações desativadas testada com banco e filas simulados. |
| 22. Segurança | A validar | Remetente, aprovação estrita, escopo do projeto e assinatura do webhook têm testes locais. Validar permissões reais e isolamento entre contas. |
| 23. Testes | Parcial | Veja a [validação operacional](arquitetura-operacional.md). Sem homologação externa. |
| 24. Fases | Em andamento | Há código para as dez fases. A prioridade atual é validar o Trello antes de expandir a automação. |
| 25. Entregáveis | Parcial | Guia, diagramas, configurações e inventário disponíveis. Faltam evidências da execução integrada e resultados de recuperação real. |

## Como confirmar a próxima entrega

1. No ambiente com acesso ao Trello, executar `node scripts/trello-backlog.mjs --dry-run` e conferir o destino. A prévia lista as dez propostas. A prévia verifica conflitos de cartões existentes antes da escrita.
2. Executar `node scripts/trello-backlog.mjs --apply`. Confirmar os cinco quadros e dez cartões no Backlog do NOUS. Repetir e conferir zero criações. O [script](../scripts/trello-backlog.mjs) usa códigos TRELLO-001 a TRELLO-010 para o planejamento inicial. Esses cartões não são demandas aprovadas nem possuem vínculo automático com o PostgreSQL.
3. Seguir o [guia de banco e cadastro](gestao-projetos.md#primeiro-uso) e associar os IDs com `npm run trello:setup`. Conferir a prévia antes da escrita.
4. Aprovar uma demanda controlada no WhatsApp. Verificar o mesmo código no PostgreSQL, no cartão e na resposta final. Repetir a entrega de um evento e confirmar que o cartão continua único.

## Trello · O que falta para operar pelo Atlas

| Prioridade | Verificação | Critério de conclusão |
|---|---|---|
| 1. Escrita | A consulta do proprietário confirmou leitura. Este ambiente ainda falha no DNS. | Ver os cinco quadros e os dez cartões no NOUS. Conferir a lista, etiquetas e visibilidade. A verificação do script confere títulos, inclusive de cartões arquivados. |
| 2. Banco | O bootstrap e o script trabalham com um catálogo temporário. O setup normal usa os projetos ativos no banco. | Conferir esquema e histórico de migrations antes de aplicar DDL. Importar os projetos e persistir os IDs do quadro, listas e etiquetas com o setup normal. |
| 3. Entrada manual | O script usa NOUS-BACKLOG e a sincronização usa NOUS-ID com UUID. O comando trello:sync só envia tarefas locais liberadas para a fila. | Usar a [importação pelo WhatsApp](gestao-projetos.md#usar-um-cartão-existente) e confirmar o ID após aprovação. Repetir sem criar outro cartão. |
| 4. Saída | O handler reproduz transições em ordem e atualiza o conteúdo e o checklist da última etapa. Atribuição gerencial e agente da etapa podem divergir. | Testar avanço, reprovação, bloqueio e conclusão no mesmo cartão. Conferir a preservação do texto e das etiquetas externas nos cartões adotados. |
| 5. Eventos | O webhook autentica e registra eventos. Não importa novas demandas. | Configurar TRELLO_APP_SECRET e TRELLO_WEBHOOK_CALLBACK_URL em HTTPS, conferir a prévia de trello:webhooks, registrar e testar evento repetido. A saída REST funciona sem webhook. |
| 6. Complementos | Prazos, comentários de decisão e tempo acumulado por coluna foram integrados. | Falha de gravação após atualização do cartão e repetição de eventos cobertas em simulação. Validar com a API real. |

Com DB_SYNCHRONIZE=true, verifique se o TypeORM já criou tabelas antes de executar db:migrate. As migrations iniciais usam CREATE TABLE. Desligar a sincronização não remove tabelas preexistentes. Não apague estruturas para resolver um conflito.

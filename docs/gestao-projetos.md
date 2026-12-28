# NOUS · Projetos, Atlas e integrações

Consulte as [políticas por etapa](arquitetura-operacional.md) e o [estado da arquitetura](estado-arquitetura-nous.md) para conferir o que já foi validado em cada integração.

O PostgreSQL guarda o estado oficial. James recebe o pedido no WhatsApp, Atlas propõe até seis tarefas e o proprietário aprova o conjunto na conversa direta. A aprovação grava o histórico, registra as tarefas prontas e agenda a sincronização antes da execução. O Trello reflete o Kanban. Slack e tbfernandes são opcionais.

## Primeiro uso

1. Use a configuração existente de PostgreSQL e Redis. As migrations são incrementais sobre um banco NOUS que já tenha o núcleo, incluindo `tasks`, conversas e `agent_executions`. Para um banco com migrations use `DB_SYNCHRONIZE=false`. Não aplique o DDL de criação sobre tabelas homônimas já criadas pelo synchronize.
2. Rode `npm run build`. Os comandos seguintes usam o JavaScript em dist. `npm run projects:smoke` inicializa o Nest com provedores simulados de banco e filas e desliga os canais externos.
3. Confira o [catálogo de exemplo](../projects.example.json). A prévia abaixo usa um quadro vazio em memória para cada projeto e dispensa credenciais e banco.

```sh
npm run trello:setup -- --dry-run --offline
```

4. Copie o catálogo para `projects.local.json`, ignorado pelo Git. Revise as categorias e contas sugeridas. Preencha `workspacePath` com o caminho absoluto do checkout autorizado para cada projeto antes de aprovar execuções. Edite o arquivo e reimporte para cadastrar ou redefinir projetos. Sem argumento, o importador só acrescenta os exemplos ausentes. O slug identifica o cadastro e o prefixo é exclusivo e estável. Os vínculos de quadro e canal são preservados.

```sh
npm run db:inspect
# Somente em banco administrado por migrations e com o núcleo instalado
npm run db:migrate
npm run projects:import -- projects.local.json
```

O comando `db:inspect` é somente leitura. Confira tabelas, histórico de migrations, coluna `due_at`, vínculos e diretórios. `db:migrate` recusa a execução com sincronização automática ativa ou com a tabela projects criada sem o registro da migration inicial. Em banco mantido pelo synchronize, verifique o esquema gerado antes de migrar para outro método. Nunca apague as tabelas para contornar uma divergência.

Na versão atual, confira também os três indicadores de `workflow` em `npm run db:inspect`. Todos devem estar em `true` antes do teste pelo WhatsApp. Eles verificam o contexto do plano em `conversations.pending_project`, a ordem das etapas em `task_activities.task_version` e os detalhes técnicos em `agent_messages.internal_content`. Para o NOUS, confira se o projeto `nous` tem `workspace: true` e um ID em `board` após o setup.

Cada entrada admite nome, slug, prefixo, categoria, conta, status, prioridade, descrição, objetivos, repositório, pasta, contexto de conhecimento, agentes habilitados, ajustes e vínculo estratégico. As contas são `personal` e `work`. As categorias são `personal`, `academic` e `professional`. Configure a conta de trabalho no agent-kit para os projetos que a utilizam. Nunca inclua segredos em campos de contexto.

## Projetos cadastrados

A tabela lista os projetos ativos de `projects.local.json`. Uma entrada sem `status` é importada como ativa.

| Nome              | Prefixo | Categoria    | Pasta                                       |
| ----------------- | ------- | ------------ | ------------------------------------------- |
| Contexty          | CTX     | personal     | `/home/thiagobfer/dev/contexty`             |
| Orbita            | ORB     | professional | `/home/thiagobfer/dev/orbita`               |
| Nimbus            | NIM     | professional | `/home/thiagobfer/dev/nimbus`               |
| Nimbus Telemetria | NTL     | professional | `/home/thiagobfer/dev/nimbus-telemetria`    |
| tbfernandes       | TBF     | personal     | `/home/thiagobfer/dev/tbfernandes-software` |
| NOUS              | NOUS    | personal     | `/home/thiagobfer/dev/thiago-agent`         |

## Execução de desenvolvimento e Trello

Todo desenvolvimento no NOUS exige plano aprovado e cartão confirmado. A entrada pode ser uma conversa, uma solicitação ao Atlas ou um POST autenticado em `/tasks`. Inclua um único projeto no pedido, por exemplo `{"request":"Implementar login no Contexty"}`. A API não aceita cartão nem aprovação como prova de autorização.

### Do pedido à aprovação pelo WhatsApp

1. Envie ao James `Crie uma skill para o James verificar a saúde dos serviços no agent-workspace, sem commit`. Com `PROJECT_ASSISTANT_SLUG=nous`, o Atlas associa esse pedido interno ao NOUS ativo. Se você citar outro projeto, a indicação explícita tem prioridade. Se faltar identificar o projeto, responda só com o nome. O pedido fica salvo na conversa.
2. Revise a proposta. Uma resposta como `sim, mas inclua o status do Redis` complementa a demanda. O Atlas invalida o plano substituído e apresenta novos códigos. Para desistir de uma proposta da conversa, envie `cancela esse plano`.
3. Responda `pode seguir` imediatamente após a proposta. Se houve outra mensagem nesse intervalo, use `aprovo NOUS-001` com o código principal recebido. Use o código também para planos vindos da API, do Slack ou de um cartão importado.
4. O primeiro retorno confirma a aprovação e informa a espera pelo cartão e pelas dependências. A mensagem com o código e o início da análise só sai quando o worker confirmar o cartão e iniciar a tarefa. Pergunte `O Trello está configurado?` para consultar o vínculo salvo do projeto em discussão. A consulta não testa a conexão com a API.

### Liberação da execução

- Em pedidos da API ou do fluxo antigo do James, o Supervisor pode fazer a triagem em modo de leitura. Se identificar desenvolvimento sem vínculo, o grafo para antes do Developer. O Atlas encaminha a proposta ao WhatsApp do proprietário. Sem projeto inequívoco, a resposta pede identificação. O resultado da Task de entrada, disponível em `GET /tasks/:taskId`, descreve a triagem. A execução técnica aprovada tem ID próprio. Concluir a triagem não significa que a alteração foi entregue.
- A aprovação coloca os itens em A fazer. Cada item sem dependências pendentes recebe uma execução local em QUEUED. O outbox do Trello cria ou atualiza o cartão e grava o vínculo antes de solicitar o envio ao BullMQ. Uma nova entrega usa a mesma chave por execução. O worker confirma o ID, o quadro e a lista e exige cartão aberto antes de marcar RUNNING. As correções do Reviewer reutilizam o cartão.
- Se o cartão ficar indisponível depois do envio à fila, o job permanece pendente com nova verificação em até cinco minutos. As entregas de cartão permanecem pendentes com espera progressiva. Para antecipar uma reconciliação após corrigir o vínculo, execute `npm run trello:sync`. Cartões arquivados precisam de intervenção. O NOUS não os desarquiva automaticamente.
- Conversas, pesquisas externas, envio simples de texto e trilhas de estudo fora do fluxo de projeto dispensam cartão. Demandas explicitamente gerenciadas pelo Atlas usam o Kanban mesmo quando envolvem pesquisa. O controle é feito antes de iniciar a execução. Uma indisponibilidade posterior não interrompe uma chamada já iniciada.

### Etapas e histórico dos agentes

Após a aprovação, o mesmo cartão passa por **A fazer → Em desenvolvimento → Em revisão → Documentação → Concluído** quando há código aprovado na primeira revisão. Uma revisão que pede ajustes devolve o cartão ao desenvolvimento. Um impedimento leva a **Bloqueado**. Início da análise, pergunta técnica e resposta geram comentários de andamento, sem expor o detalhe técnico.

Cada transição recebe uma versão. Se várias etapas ocorrerem entre duas sincronizações, o worker reproduz as mudanças de lista em ordem e salva a última versão confirmada em `external_references.trello.syncedVersion`. Uma nova tentativa confere o estado do cartão antes de repetir uma escrita. Se a fila falhar depois da confirmação do cartão, o NOUS tenta liberar a mesma execução usando a chave original. A reconciliação manual relê o quadro mesmo com a versão em dia. Apenas as transições registradas com versão podem ser reproduzidas.

Com `AGENT_COMMUNICATION_ENABLED=true`, envie `histórico NOUS-001` pelo WhatsApp do proprietário. O Atlas mostra até 12 mensagens recentes da tarefa, em ordem cronológica, com remetente, destinatário e tipo. Cada subtarefa tem seu próprio código. O banco guarda resumos de até 1.500 caracteres, com filtragem de credenciais reconhecidas e de blocos de código cercados por três crases. A consulta exibe até 210 caracteres por mensagem. Trello e Slack recebem textos de andamento separados. Os limites de mensagens por demanda e de rodadas por par podem encurtar o histórico.

## Acesso aos repositórios

Cada projeto declara em `projects.local.json` onde está o git (`repositoryHost`) e o **nome** da variável do token (`tokenEnv`). O valor do token fica só no `.env`, que os agentes não conseguem ler.

| Projeto                                                                    | Servidor                       | Organização / projeto | Variável                                                  |
| -------------------------------------------------------------------------- | ------------------------------ | --------------------- | --------------------------------------------------------- |
| Orbita                                                                     | Forgejo (`git.exemplo.com.br`) | exemplo               | `ORBITA_ACCESS_TOKEN`                                     |
| Nimbus (`~/dev/nimbus`, com `nimbus-telemetria` dentro), Nimbus Telemetria | Azure DevOps                   | exemplo-org / nimbus  | `NIMBUS_ACCESS_TOKEN`                                     |
| Acme                                                                       | Azure DevOps                   | AcmeGroup / APPCloud  | `ACME_ACCESS_TOKEN`                                       |
| Contexty                                                                   | Azure DevOps                   | contexty / Contexty   | `CONTEXTY_ACCESS_TOKEN`                                   |
| tbfernandes                                                                | GitHub                         | thiagobfernandes      | sem token: usa o login do `gh` (`authentication: gh_cli`) |

Com o token preenchido e o app reiniciado, Supervisor, Developer e Reviewer das tarefas do projeto ganham a ferramenta `list_open_pull_requests`. O agente escolhe só o repositório, entre os do projeto (`repositories` ou `defaultRepository`); servidor, organização e token ficam com o NOUS (`RepositoryHostHttpAdapter`). Sem token, a ferramenta não aparece.

Por enquanto é só leitura. Commit, push e abertura de PR ainda não existem: a próxima etapa é uma entrega controlada pelo NOUS (branch `nous/<código>`, PR, nunca push direto na `main`, nunca merge), só em tarefa aprovada.

Validado só com respostas simuladas nos testes; a primeira chamada real acontece quando os tokens forem preenchidos.

## Trello

Configure uma [chave e um token de acesso](https://developer.atlassian.com/cloud/trello/guides/rest-api/authorization/) em `.env` com `TRELLO_ENABLED=true`, `TRELLO_KEY` e `TRELLO_TOKEN`. Use leitura para inspeção e escrita para provisionar ou atualizar cartões. O comando de inspeção lista os workspaces e os quadros do membro. Defina `TRELLO_WORKSPACE_ID` com o ID retornado e faça a prévia conectada.

```sh
npm run trello:inspect
npm run trello:setup -- --dry-run
```

Para montar os cinco quadros do catálogo de exemplo antes de conectar o PostgreSQL, use `npm run trello:bootstrap -- --dry-run`. Com autorização de escrita, `npm run trello:bootstrap` confere conflitos, cria o que falta e relê a estrutura para verificar os IDs. Com um único workspace acessível, o comando pode identificá-lo sozinho. Se houver mais de um, defina `TRELLO_WORKSPACE_ID` explicitamente. O bootstrap não grava vínculos no banco. Depois de importar os projetos, use o setup normal para associá-los. Para projetos já vinculados, prefira o setup normal, que preserva os IDs inclusive se o quadro mudou de nome.

Após aprovação do proprietário, `npm run trello:setup` reaproveita IDs, cria quadros privados e completa as nove listas e as 19 etiquetas. As duas etiquetas Documentation distinguem o tipo e o agente por cor. Conflitos com estruturas arquivadas, nomes ambíguos ou IDs ausentes interrompem a operação. O provisionamento não exclui nem renomeia estruturas. Revise a privacidade dos quadros existentes antes de vinculá-los.

`npm run trello:sync` enfileira uma reconciliação dos cartões liberados. A aplicação com o worker do outbox ativo faz a entrega. Uma referência persistida tem precedência sobre o título. Se a primeira escrita falhar após criar o cartão, o marcador NOUS-ID permite recuperar o vínculo. Um cartão manual com o mesmo código e sem marcador gera conflito. Para os cartões gerenciados, nome, descrição, etiquetas e lista vêm do NOUS. Registre observações manuais nos comentários.

### Usar um cartão existente

O [script inicial](../scripts/trello-backlog.mjs) prepara os cinco quadros e as dez atividades de implantação. Use `node scripts/trello-backlog.mjs --dry-run` para conferir o plano e `node scripts/trello-backlog.mjs --apply` para aplicar. Não exige banco. Não execute dois provisionamentos simultâneos. Depois de importar os projetos, rode `npm run trello:setup -- --dry-run` e `npm run trello:setup` para salvar os vínculos no banco.

Na conversa direta do proprietário com James, use estes comandos em ordem.

1. `Atlas backlog Trello NOUS` lista até 30 cartões abertos ainda sem vínculo, com seus IDs. A listagem não usa IA.
2. `Atlas importar nous TRELLO-001` aceita a referência inicial ou o ID completo de um cartão. Use o slug do projeto. O Atlas recebe título, descrição limitada e prazo como dados externos, sem ferramentas do quadro nessa chamada. O primeiro item do plano recebe o vínculo na transação de criação. Nenhuma escrita no Trello acontece nessa etapa.
3. Confira o plano e envie `aprovo NOUS-001` substituindo o código pelo informado. O serviço confirma que o cartão continua no Backlog aberto do projeto. A execução usa a proposta aprovada. Alterar o texto do cartão não altera o plano.
4. O cartão original recebe o prefixo do NOUS e preserva título, descrição e etiquetas alheias ao catálogo. O checklist gerenciado é separado. As demais entregas do plano recebem cartões próprios. A etiqueta de agente acompanha a etapa, sem trocar o responsável oficial. Os comentários de decisão usam um marcador de entrega. A deduplicação consulta até mil ações recentes do quadro.
5. `Atlas tempo por coluna semanal do NOUS` soma as horas de cada tarefa em cada etapa dentro da janela. Tempos de tarefas paralelas se somam. O cálculo usa transições internas, exclui tempo após conclusão ou cancelamento e não representa horas trabalhadas por uma pessoa.

Para [webhooks](https://developer.atlassian.com/cloud/trello/guides/rest-api/webhooks/), configure `TRELLO_APP_SECRET` e `TRELLO_WEBHOOK_CALLBACK_URL` com a URL HTTPS pública exata terminando em `/webhooks/trello`. Com o app ativo, use `npm run trello:webhooks -- --dry-run` e, após autorização, `npm run trello:webhooks`. HEAD confirma o endpoint. POST valida X-Trello-Webhook sobre os bytes originais e a URL. O ID da ação evita duplicação. O webhook audita eventos de cartão e checklist. Com `TRELLO_BACKLOG_ALERTS_ENABLED=true`, um evento createCard na lista Backlog enfileira um aviso ao proprietário com o ID e o comando de importação. O padrão é desligado. A importação pelo WhatsApp também funciona sem webhook. Um comentário ou uma movimentação manual nunca inicia uma execução.

O adapter REST usa `POST /lists` com `idBoard` para [listas](https://developer.atlassian.com/cloud/trello/rest/api-group-lists/) e `POST /checklists` com `idCard` para [checklists](https://developer.atlassian.com/cloud/trello/rest/api-group-checklists/). Também implementa as operações de [quadros](https://developer.atlassian.com/cloud/trello/rest/api-group-boards/) e [cartões](https://developer.atlassian.com/cloud/trello/rest/api-group-cards/). Atlas recebe `trello_lists`, `trello_cards` e `trello_labels` no servidor MCP interno `agent-tools` do Claude somente para um projeto vinculado. As três ferramentas usam o mesmo ProjectBoardPort e não aceitam identificadores de outros quadros. A escrita passa pelos casos de uso e pelo outbox. Não é necessário instalar outro servidor de Trello.

## Slack

Crie um app no workspace NOUS, instale o bot e configure `SLACK_ENABLED`, `SLACK_WORKSPACE_ID`, `SLACK_BOT_TOKEN` e `SLACK_OWNER_USER_ID`. Usuários adicionais em `SLACK_AUTHORIZED_USER_IDS` podem consultar canais vinculados. Para [Socket Mode](https://docs.slack.dev/apis/events-api/using-socket-mode/), ative o modo no app, crie um app token com connections:write e use `SLACK_APP_TOKEN`. Sem Socket Mode o canal funciona apenas para saída. Não há endpoint HTTP de eventos Slack.

- Para publicar e consultar canais, use [chat:write](https://docs.slack.dev/reference/methods/chat.postMessage/), [channels:read e groups:read](https://docs.slack.dev/reference/methods/conversations.list/).
- Para provisionar, confira [channels:manage e groups:write](https://docs.slack.dev/reference/methods/conversations.create/) e [channels:join](https://docs.slack.dev/reference/methods/conversations.join/). Reinstale o app após alterar escopos. Convide o bot para canais privados existentes.
- Para menções, assine app_mention com app_mentions:read. Para nomes lógicos sem menção ao bot, assine message.channels ou message.groups com channels:history ou groups:history conforme o canal.

```sh
npm run slack:test
npm run slack:inspect
npm run slack:setup -- --dry-run
```

O teste consulta auth.test sem publicar. Após aprovação, `npm run slack:setup` cria ou reaproveita canais e associa os IDs aos projetos. Canais profissionais são privados por padrão. O app usa uma única identidade e formata responsável, função, tipo, horário, destinatário, execução e tarefa. `SLACK_REPLY_CHANNEL` aceita slack, whatsapp ou both para o proprietário. Pedidos de plano pelo Slack também entram na fila de entrega ao dono. A decisão final exige WhatsApp.

## tbfernandes

O [inventário das 33 ferramentas](tbfernandes-tools.md) foi obtido pelo registro MCP local. Aponte `AGENT_MCP_TBFERNANDES_ENTRY` para o index.ts do servidor, configure a conta no arquivo próprio do servidor em `~/.config/tbfernandes-mcp/.env` e vincule `integrations.tbfernandes.projectId` com um UUID real retornado por list_projects. Pode-se associar goalId e guardar milestoneId. Habilite `TBFERNANDES_SYNC_ENABLED` para sincronizar. Projeto sem vínculo também sincroniza: a tarefa nasce sem projeto no tbfernandes, com o identificador do projeto na tag.

O gateway consulta projetos, tarefas, sprints, metas e marcos. A sincronização usa list_tasks, create_task, update_task e change_task_status. Toda tarefa aprovada vai para o tbfernandes e para o Trello, uma a uma, com o tbfernandes primeiro (decisão do dono, 28/12/2026). Se o tbfernandes falhar, o cartão é criado só no Trello e a outbox tenta de novo até os dois ficarem iguais. O status oficial continua no NOUS: título, descrição, prazo, prioridade e checklist editados à mão no tbfernandes são sobrescritos na próxima mudança da tarefa. Em projeto profissional, a descrição não vai para o tbfernandes. O cadastro de projetos, vínculos diretos de subtarefas com marcos e relatórios agregados exigiriam novos contratos no servidor. O campo milestoneId é local. Nenhuma alteração em outro repositório é necessária para a sincronização básica.

## Uso e controles

Configure `WHATSAPP_OWNER_PHONE` e inclua o mesmo número em `WHATSAPP_ALLOWED_PHONES`. O remetente precisa ser resolvido pelo WhatsApp e a conversa deve ser direta.

| Canal    | Mensagem                                         | Resultado                                                                          |
| -------- | ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| WhatsApp | Atlas, planeje recuperação de senha no Contexty  | Proposta com critérios, riscos e códigos                                           |
| WhatsApp | pode seguir                                      | Aprova o plano apresentado na mensagem imediatamente anterior do Atlas na conversa |
| WhatsApp | histórico CTX-001                                | Mostra as últimas trocas registradas para a tarefa                                 |
| WhatsApp | aprovo CTX-001                                   | Aprova a demanda inteira identificada pelo código raiz                             |
| WhatsApp | Atlas, resumo semanal do Orbita                  | Atividades, tarefas, consumo e custo do projeto                                    |
| WhatsApp | Atlas, consulte o Trello do Contexty             | Consulta econômica com ferramentas do quadro                                       |
| Slack    | @Atlas quais tarefas estão bloqueadas?           | Relatório do projeto do canal                                                      |
| Slack    | @Developer progresso da CTX-042                  | Estado registrado da tarefa                                                        |
| Slack    | @Atlas crie uma tarefa para recuperação de senha | Proposta para o proprietário aprovar no WhatsApp                                   |

O [arquivo de ambiente](../.env.example) contém as opções. Planejamento usa AGENT_PROJECT_MANAGER_PLANNING_MODEL ou o modelo principal. Consultas abertas usam AGENT_PROJECT_MANAGER_MODEL. Status, movimentação, checklist, comunicação de etapas e relatórios não geram inferência. O limite de revisão é três. Uma dúvida técnica pode retornar ao Supervisor uma vez. O limite de mensagens por demanda e o de rodadas por par ficam em AGENT_COMMUNICATION_MAX_MESSAGES e AGENT_COMMUNICATION_MAX_ROUNDS.

Use PROJECT_MAX_CONCURRENCY para a fila técnica compartilhada. PROJECT_EXECUTION_TIMEOUT_MS, PROJECT_TASK_MAX_TOKENS e PROJECT_TASK_BUDGET_USD são verificados entre etapas e não interrompem uma chamada já em voo. PROJECT_MONTHLY_BUDGET_USD usa o mês UTC e o custo registrado antes de iniciar cada execução. Zero desliga o limite. Custos indisponíveis do provedor alternativo não entram na estimativa. Os filtros de agente e código afetam a lista e as atividades. O consumo apresentado é do projeto.

Relatórios usam janelas móveis de 1, 7 ou 30 dias. PROJECT_DAILY_ENABLED, PROJECT_WEEKLY_REPORT_ENABLED e PROJECT_BLOCKER_ALERTS_ENABLED começam desligados. A agenda usa PROJECT_DAILY_CRON também para bloqueios, PROJECT_WEEKLY_CRON para o semanal, PROJECT_REPORT_TIMEZONE e PROJECT_REPORT_CHANNELS. Os canais aceitos são whatsapp, slack e both.

## Componentes

```mermaid
flowchart LR
  W[WhatsApp] --> J[James]
  J --> A[Atlas]
  S[Slack Socket Mode] --> A
  A --> P[ProjectManagementModule]
  A --> M[MCP interno do Claude]
  M --> B[ProjectBoardPort]
  B --> T[Trello REST]
  P --> D[(PostgreSQL)]
  D --> O[Outbox e BullMQ]
  O --> B
  O --> S
  O --> F[tbfernandes MCP]
  O --> G[Task e LangGraph]
  G --> P
  T --> H[Webhook autenticado]
  H --> D
```

## Comunicação

```mermaid
flowchart LR
  James <--> Atlas
  Atlas --> Supervisor --> Developer
  Developer -->|Dúvida técnica| Supervisor
  Developer -->|Mudanças| Reviewer
  Reviewer -->|Correções| Developer
  Reviewer -->|Aprovado| Documentation
  Documentation --> Finalizer
  Developer -->|Pesquisa sem mudanças| Finalizer
  Finalizer --> James
  Supervisor -->|Impedimento| Atlas
```

## Uma demanda

```mermaid
sequenceDiagram
  actor Dono
  participant James
  participant Atlas
  participant DB as PostgreSQL
  participant Worker as BullMQ e LangGraph
  participant Board as Trello
  Dono->>James: Pedido no projeto
  James->>Atlas: Escopo único
  Atlas->>DB: Proposta e dependências
  Atlas-->>Dono: Plano com código raiz
  Dono->>James: aprovo CTX-001
  James->>DB: Bloqueia demanda e registra aprovação, Task e outbox
  DB->>Board: Outbox cria ou vincula cartão em A fazer
  Board-->>DB: Confirma cartão, quadro e lista
  DB->>Worker: Enfileira itens sem dependências pendentes
  Worker->>Board: Verifica cartão aberto em A fazer
  Worker-->>James: Início da análise com código da tarefa
  loop Etapas
    Worker->>DB: Estado, histórico, mensagens e outbox
    DB-->>Board: Entrega assíncrona
  end
  Worker->>James: Resultado ou impedimento
  James-->>Dono: Resposta
```

## Modelo de dados

```mermaid
erDiagram
  projects ||--o| project_task_counters : numera
  projects ||--o{ project_tasks : organiza
  project_tasks ||--o{ project_tasks : agrupa
  project_tasks ||--o{ tasks : executa
  tasks ||--o{ agent_executions : mede
  project_tasks ||--o{ task_activities : registra
  project_tasks ||--o{ agent_messages : comunica
  agent_messages }o--o| agent_conversations : thread
  projects ||--o{ integration_events : deduplica
  project_tasks ||--o{ integration_outbox : sincroniza
```

As relações de execução, dependências, referências externas, checklist e integrações usam JSONB. A atribuição atual fica em assigned_agent. A thread usa o UUID da tarefa e o canal persistido. O diagrama inclui vínculos lógicos. As migrations [CreateProjectManagement](../src/modules/project-management/infrastructure/persistence/migrations/2026122000000-CreateProjectManagement.ts) e [CreateDelivery](../src/modules/project-management/infrastructure/persistence/migrations/2026122000001-CreateDelivery.ts) criam as tabelas e índices novos. [AddProjectTaskDue](../src/modules/project-management/infrastructure/persistence/migrations/2026122000002-AddProjectTaskDue.ts) adiciona o prazo opcional em UTC. [TrackProjectWorkflow](../src/modules/project-management/infrastructure/persistence/migrations/2026122000003-TrackProjectWorkflow.ts) acrescenta o contexto da proposta, a versão da transição e o resumo interno.

## Arquivos e responsabilidades

| Área                              | Arquivos principais                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cadastro, configuração e comandos | [projects.example.json](../projects.example.json), [.env.example](../.env.example), [package.json](../package.json), [nous.cli.ts](../src/modules/project-management/infrastructure/nous.cli.ts)                                                                                                                                                                                                    |
| Atlas e conhecimento              | [project-manager](../src/modules/agents/project-manager/), [oito guias de gestão](../knowledge/project-management/), [atlas.service.ts](../src/modules/project-management/application/services/atlas.service.ts)                                                                                                                                                                                    |
| Demanda e execução                | [project-plan.builder.ts](../src/modules/project-management/application/services/project-plan.builder.ts), [project-execution.service.ts](../src/modules/project-management/application/services/project-execution.service.ts), [project-task-tracker.service.ts](../src/modules/project-management/application/services/project-task-tracker.service.ts)                                           |
| Trello                            | [adapter REST e simulação](../src/modules/project-management/infrastructure/trello/), [provisionamento](../src/modules/project-management/application/services/provision-boards.service.ts), [ferramentas MCP](../src/modules/project-management/application/services/trello-tools.ts), [webhook](../src/modules/project-management/presentation/trello-webhook.controller.ts)                      |
| Entregas                          | [outbox](../src/shared/outbox/), [comunicação interna e Slack](../src/modules/agent-communication/), [adapter tbfernandes](../src/modules/project-management/infrastructure/tbfernandes.adapter.ts)                                                                                                                                                                                                 |
| Integração com o núcleo existente | [WhatsApp](../src/modules/whatsapp/application/use-cases/receive-whatsapp-message.use-case.ts), [conversas](../src/modules/conversations/), [execução](../src/modules/orchestration/application/use-cases/execute-task.use-case.ts), [LangGraph](../src/modules/orchestration/application/workflows/task-execution.workflow.ts), [agent-kit](../src/shared/agent-kit/), [bootstrap](../src/main.ts) |
| Validação                         | [cenários do projeto](../src/modules/project-management/application/services/project-management.spec.ts), [contrato REST](../src/modules/project-management/infrastructure/trello/trello-board.adapter.spec.ts), [inicialização](../scripts/projects-smoke.mjs)                                                                                                                                     |

## Verificação e limites

Rode `npm run lint`, `npm test`, `npm run build`, `npm run projects:smoke` e a prévia offline. A suíte usa dados fictícios e transporte HTTP simulado. O smoke usa o módulo raiz compilado e substitui DataSource, filas e registro de workers. Não valida as migrations em PostgreSQL nem a entrega real em Redis. A entrega é pelo menos uma vez. Uma falha depois de publicar no Slack e antes de persistir a thread pode duplicar a primeira mensagem. A migration 2026122000004 adiciona o escopo da aprovação e o diário de etapas. O worker recompõe a execução de projeto quando a fila reentrega o job. Escritas interrompidas sem confirmação ficam bloqueadas. Uma execução bloqueada exige intervenção do proprietário.

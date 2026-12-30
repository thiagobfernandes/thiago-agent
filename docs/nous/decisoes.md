# NOUS · Decisões do roadmap

Decisões tomadas durante a execução do roadmap, cada uma com o motivo e o que o dono pode querer rever. As marcadas **para revisão** foram tomadas sem consulta (o dono pediu para seguir sem perguntar) e seguem o roadmap como documento oficial.

## RM-003

| Decisão | Motivo | Revisão |
|---|---|---|
| Categoria sai do texto (`TaskManager.classify`); mudança vence análise | O texto é a única fonte que o dono controla; a intenção `plan` do James cobre "verificar" e não diz se é escrita | — |
| Sem categoria, o padrão é auditoria (leitura), exceto importação explícita de cartão do Backlog, que é desenvolvimento | Menor privilégio. O cartão do Backlog é, por definição, trabalho a fazer | **para revisão** |
| Pedido sem verbo que diga o que fazer: o Atlas pergunta e não cria demanda | Roadmap: "peça esclarecimento" em vez de assumir | — |
| Plano antigo na fila sem operação gravada e sem verbo reconhecível bloqueia no `confirmCard` | Antes virava desenvolvimento; agora pede reavaliação | — |
| Hook `operation-access.hook.ts` no Claude Agent SDK, além da lista de ferramentas | Defesa em profundidade: vale com `bypassPermissions` e se uma ferramenta escapar da lista. No Codex as ferramentas já vêm da política, sem hook equivalente | — |

## RM-004

**Substitui a escolha anterior "para o dono, o James vê o histórico inteiro"** (linha de base, divergência 3). O roadmap, documento oficial, pede que nenhum conteúdo profissional chegue à conta pessoal, e a escolha anterior mandava todo o histórico ao James na conta pessoal. O que continua valendo de "James decide sempre": é o James quem entende a mensagem e escolhe a ação; só o contexto e a conta mudaram. **Para revisão.**

### Como o escopo é decidido

1. Antes de qualquer prompt, `buildConversationScope` procura no texto projetos conhecidos (nome, slug, prefixo, repositório, alias), sem chamar modelo.
2. Um projeto protegido (profissional ou confidencial) citado → rodada desse projeto.
3. Nenhum projeto citado e plano pendente de projeto protegido → rodada desse projeto (o "pode seguir" continua no plano). Sem plano pendente, vale o projeto da última resposta do assistente (RM-006: "dá uma resumida nesse plano" logo depois da aprovação). Mensagens fora do assunto nesse momento também vão para a conta de trabalho: é a direção segura (conteúdo pessoal na conta de trabalho, nunca o contrário). **Para revisão.**
4. Outro projeto citado (mesmo pessoal) → sai do escopo do plano pendente.
5. Dois projetos protegidos na mesma mensagem → não há escopo seguro; o James não é chamado e o dono recebe "um projeto em cada mensagem".

### Matriz de acesso do James (conversa do dono)

| Rodada | Conta | Histórico no prompt | Plano pendente | Lista de projetos | Especialistas | Conta de trabalho fora |
|---|---|---|---|---|---|---|
| Pessoal | pessoal | sem mensagens marcadas como protegidas nem que citem projeto protegido | só se não for de projeto protegido | só projetos não protegidos | sim | — |
| Projeto profissional X | trabalho (`routeContextProjectAccount`, X em `AGENT_WORK_PROJECTS`) | só mensagens marcadas com X ou, sem marca, que citem só X | só se for de X | só X | não (rodam na conta pessoal) | a rodada para com aviso, sem fallback pessoal |
| Projeto pessoal confidencial X | pessoal | igual ao profissional | só se for de X | só X | sim | — |
| Dois projetos protegidos | nenhuma (sem modelo) | — | — | — | — | — |
| Não-dono | pessoal | sem nada de projeto protegido (regra anterior, `buildSafeHistory`) | bloqueado se protegido | nenhuma | sim | — |

Demais etapas, sem mudança: Atlas planejando projeto profissional → trabalho, com fallback **local** (RM-008 trata o plano genérico); execução técnica aprovada → trabalho (`routeAccount`); Finalizer → pessoal com resumo sanitizado; entrega confidencial → resumo local.

### Onde o filtro age

| Fonte | Tratamento |
|---|---|
| Histórico (`conversation_messages`) | Mensagem nova gravada com `context_project`. O filtro roda nas 20 mensagens carregadas, antes de montar o prompt. Não está no SQL porque as mensagens antigas não têm marca e dependem do nome citado |
| Plano pendente | Entra só se pertencer ao escopo |
| Lista de projetos | `atlas.projectNames(scope)` |
| Mensagens citadas (reply do WhatsApp) | O adapter extrai só o texto da própria mensagem; o conteúdo citado não chega ao James |
| Especialistas | Bloqueados em rodada profissional |
| Cache, vetores, anexos ao James | Não existem hoje no fluxo do James. Quando existirem, a chave precisa incluir conta e projeto |
| Logs | O aviso novo leva só o erro; nenhum texto de mensagem |

### Limites conhecidos

- A detecção é textual: projeto citado por apelido não cadastrado em `aliases` não é reconhecido e a rodada fica pessoal. Mitigação: cadastrar aliases. A alternativa (perguntar ao modelo) mandaria o texto à conta pessoal, que é exatamente o que o roadmap proíbe.
- Prefixo curto que coincide com palavra comum (ex.: "DIA" em "bom dia") faz a rodada cair no projeto. A falha é para o lado seguro (conta de trabalho / histórico restrito), mas pode confundir. Prefixos de 3 letras que sejam palavras do português devem ganhar um alias mais específico.
- O schema de `conversation_messages` é mantido pelo `DB_SYNCHRONIZE` (não há migration desse módulo); a coluna nova é nullable e aditiva.
- Validado só com mocks: o roteamento real para a conta de trabalho depende de `AGENT_WORK_CLAUDE_CONFIG_DIR` configurado e não foi exercitado.

## RM-005

### Identidades separadas

| Identidade | Onde | Para quê |
|---|---|---|
| Evento de transporte | `inbound_events` (canal, chat, id da mensagem no WhatsApp), índice único | Uma entrega repetida não decide de novo nem repete efeito |
| Demanda | `project_tasks` (código, `demand_id`) e o evento idempotente `plan:<hash(requesterId, messageId)>` do Atlas | O mesmo pedido não abre duas demandas |
| Execução | `tasks` + `workflow_steps` (diário) e o `jobId = taskId` no BullMQ | A mesma execução retoma do diário sem repetir etapa confirmada |

O hash do texto não entra na chave: duas mensagens iguais com ids diferentes são duas mensagens.

### Ciclo do evento de entrada

| Estado | Quando | Reentrega encontra… |
|---|---|---|
| `processing` | Reservado (`INSERT … ON CONFLICT DO NOTHING`) | Mesmo processo e dentro do prazo (15 min): descarta. Outro processo (reinício) ou prazo vencido: retoma com `UPDATE` condicional, sem regravar o pedido no histórico |
| `failed` | Exceção antes de gravar a resposta | Retoma |
| `replied` | Resposta gravada no histórico, **na mesma transação** | Reenvia a mesma resposta, sem chamar o James |
| `sent` | O canal confirmou o envio (`ConfirmReplySentUseCase`) | Nada |

### Escolhas

| Decisão | Motivo | Revisão |
|---|---|---|
| Resposta da conversa não passa pela outbox; o estado `replied` + reenvio na reentrega fazem o papel | A resposta já sai logo depois do commit, e a confirmação fecha o ciclo. Mover para a outbox mudaria a ordem com o restart e os avisos de erro sem ganho de garantia | **para revisão** |
| Reserva identificada por processo (id gerado no boot) | O app roda em instância única no pm2: reserva de outro id é de um processo que caiu. Com várias instâncias, trocar por lease curto com renovação | — |
| Reenvio pode repetir uma resposta se a queda for entre o envio e a confirmação | Não há como saber se o WhatsApp entregou. Promessa: um efeito lógico por evento, resposta pelo menos uma vez | — |
| Aprovação concorrente continua protegida pelo `lockDemand` (`FOR UPDATE`) + checagem de estado | Já existia e é a chave da demanda; o harness imita o lock para provar o fluxo | — |
| Entregas pela outbox (job, Trello, tbfernandes) seguem como estavam | Já gravam a intenção na mesma transação, com `idempotencyKey`, reserva por prazo e handler que confere o estado remoto (`task-queue` só enfileira tarefa `QUEUED`) | — |
| `inbound_events` e a coluna nova de `conversation_messages` são criadas pelo `DB_SYNCHRONIZE`, como o resto do módulo conversations | Não há migration desse módulo. Em produção com `DB_SYNCHRONIZE=false`, a tabela precisa existir antes de subir esta versão | **para revisão** antes do deploy |

### Provas

- Offline: `inbound-event.service.spec.ts` (reserva, retomada por outro processo, prazo, corrida na retomada, reenvio, confirmação), cenários de repetição em `test/scenarios`, `create-task.outbox-recovery.spec.ts` (queda antes e depois de publicar o job), `receive-whatsapp-message.use-case.spec.ts` (duplicata não envia nada; confirmação depois do envio).
- SQL real: `inbound-event.typeorm.repository.integration.spec.ts` rodou contra um Postgres 16 descartável em contêiner local (8 reservas concorrentes → 1 vence; retomadas concorrentes → 1 vence; `release` não desfaz `replied`). Fica pulado no `npm test`; para repetir: `TEST_DATABASE_URL=postgres://... npx vitest run <arquivo>`.
- Não validado: Baileys reentregando de verdade e o reinício real pelo pm2.

## RM-006

### Diagnóstico

A conversa guardava **um** plano pendente (`pendingProject`) e `closePlanning` apagava tudo na aprovação; as demandas não diziam de qual conversa vieram (`createdBy = project_manager`); revisões do plano não existiam. Por isso o resumo depois da aprovação, a escolha entre dois planos e a recusa de aprovação velha não tinham onde se apoiar.

### Modelo

Tabela `plan_revisions` no módulo project-management, append-only (só a aprovação é marcada depois). O schema da conversa não mudou: o vínculo é solicitante (chat) → demanda → revisão.

| Campo | Para quê |
|---|---|
| `requester_id`, `demand_id`, `project_id` | Vínculo conversa ↔ demanda |
| `revision` (único por demanda) | Ordem das versões exibidas |
| `author`, `reason` (`new_request`, `owner_complement`, `card_import`, `legacy_approval`), `supersedes_demand_id` | Quem gerou e por quê; complemento que abriu outro código aponta a demanda anterior |
| `operation`, `repositories`, `acceptance_criteria` | Escopo aprovado |
| `plan_text` | Texto exibido (já passou pelo `redactSecretText`) |
| `shown_at`, `approved_at`, `approval_event_id` | Quando apareceu e qual mensagem aprovou |

Estados da demanda (sem mudança, só o mapa): `draft` → (Atlas exibe) `awaiting_approval` → (dono aprova) `todo` → (outbox/job) `in_development`/`in_review` → `done`; `blocked` e `canceled` por decisão do dono ou falha registrada. A revisão não tem estado próprio: "esperando aprovação" é a última revisão de uma demanda em `awaiting_approval`.

### Escolhas

| Decisão | Motivo | Revisão |
|---|---|---|
| C22 pelo horário da mensagem: aprovação enviada (relógio do WhatsApp, `messageTimestamp`) mais de 2 s antes do `shown_at` da revisão atual é recusada | A mensagem não carrega a versão que o dono viu; o horário de envio é o único dado confiável. A folga cobre a diferença de relógio e a precisão de segundos | **para revisão** |
| Sem horário (API, testes antigos) não há recusa por versão | Só o WhatsApp informa o horário; a API cria task direto, sem aprovação de plano | — |
| C18 conta só demandas com revisão | Demanda antiga, sem revisão, não tem vínculo com o solicitante; inventar o vínculo daria consentimento a quem não viu o plano | — |
| Foco da rodada sem projeto citado e sem plano = projeto da última resposta | Sem isso, "dá uma resumida nesse plano" depois da aprovação caía na rodada pessoal e não via o plano profissional. A direção continua segura (só leva para a conta de trabalho) e citar outro projeto sai do foco | **para revisão** |
| Resposta de "conta de trabalho indisponível" não marca projeto | Senão toda mensagem seguinte herdaria o foco e falharia de novo | — |
| Último plano chega ao James como seção própria, "só consulta", e o prompt diz que ele nunca é aprovado | Plano em discussão e plano já aprovado têm papéis diferentes; misturar daria aceite a algo que já saiu da fila | — |
| Revisões serializadas pelo `lockProject` (o `ask` já trava o projeto) + índice único `(demand_id, revision)` | Duas alterações simultâneas na mesma demanda não perdem revisão; a segunda falha no índice em vez de sobrescrever | — |
| Migração `2026122200000-PlanRevisions` só cria a tabela, sem backfill | Registro antigo sem revisão: aprova como antes e não ganha resumo nem foco inventados | — |

### Provas

- Offline: cenários "vínculo conversa, demanda e revisão (RM-006)" em `test/scenarios` (C15 com e sem reinício, C18, C22, complemento, concorrência, legado, isolamento), `conversation-scope.builder.spec.ts` (foco da rodada anterior).
- SQL real: `plan-revision.typeorm.repository.integration.spec.ts` rodou contra um Postgres 16 descartável aplicando a migração (numeração por demanda, índice único recusa duplicata, ordem por solicitante, aprovação marcada). Pulado no `npm test` sem `TEST_DATABASE_URL`.
- Não validado: `messageTimestamp` real do Baileys (o mapper converte number ou Long) e o James real lendo a seção do último plano (eval pago, não executado).

## RM-007

### Diagnóstico

O complemento de um plano pendente cancelava a demanda e abria outra com código novo (`discardPending` + `buildPlan`); "cadê os detalhes?" e "[código] verifique os próximos passos" replanejavam; uma mensagem sobre demanda em execução só recebia "ainda está em andamento", sem registrar nada; não havia como retirar uma permissão durante a execução.

### Alvo da mensagem

1. Código citado do próprio projeto (tarefa principal). Código de outro projeto, sem código deste: pergunta qual dos dois, sem tocar em nenhum.
2. Plano pendente da conversa.
3. Sem plano: a última revisão exibida a este solicitante (RM-006), se a demanda continua aberta.

### Intenção (`classifyDemandMessage`, texto sem acento, sem modelo, até RM-012)

| Intenção | Sinal | Efeito |
|---|---|---|
| Pedido novo | "outra demanda", "nova tarefa", "pedido separado"… | Fluxo de demanda nova (o plano pendente não é retomado) |
| Retirada | "não altere/mexa/toque…" | Antes da aprovação: revisão. Na execução: restrição imediata |
| Pergunta | "cadê", "detalhes", "resume", "explica", "?"; com código citado, também verbo de análise | Estado, revisão e tarefas; nenhum modelo chamado |
| Nota | "pra constar", "fyi", "obs"… | Atividade `note_added` na demanda; credencial é recusada |
| Ajuste | "só", "inclua", "tire", "também", "mas"…; com código citado, também verbo de mudança | Antes da aprovação: revisão da mesma demanda. Na execução: atividade `change_requested`, nada muda no que roda |

Só com o foco da conversa (sem código), verbo de mudança sem marca de ajuste é pedido novo: assim uma demanda nova no mesmo projeto continua possível.

### Escolhas

| Decisão | Motivo | Revisão |
|---|---|---|
| Revisão na mesma demanda: a tarefa principal mantém id, código e cartão e recebe o conteúdo novo; as tarefas secundárias da versão anterior saem da demanda como registros cancelados próprios e as novas ganham números novos | Quem lê a demanda (aprovação, execução, cartão, tbfernandes) vê só a versão atual sem mudar nenhum leitor; o cartão é atualizado pelo id persistido na próxima sincronização | **para revisão** (códigos secundários mudam a cada revisão) |
| Restrição durante a execução = repositório retirado, gravado em `operation.withdrawnRepositories` (fora do digest da aprovação, porque só estreita) e no `ExecutionRestrictionRegistry` do processo | O hook consulta o registro a cada chamada, então vale no próximo efeito; ao retomar depois de reiniciar, a política relê da demanda | — |
| Hook nega escrita com o repositório como pasta, comando que cita o repositório e comando rodando dentro dele | Mesma rede de segurança por texto dos outros hooks; não é sandbox | — |
| "o front" casa com `orbita-front` pela parte do nome que não é o projeto; "frontend" não casa | Evita retirar repositório errado por substring; se nada casar, o Atlas pergunta qual | — |
| Ajuste de escopo durante a execução não altera a revisão em curso, só fica anotado | O roadmap pede ponto seguro antes de mudar o escopo; a revisão futura nasce quando a execução parar | — |
| Demanda concluída ou cancelada não recebe ajuste: o Atlas pede o pedido novo | "Crie nova tarefa apenas diante de um novo objetivo explícito" | — |
| Novos tipos de atividade por migração (`2026122200001`, `ALTER TYPE … ADD VALUE IF NOT EXISTS`) | A coluna é enum do Postgres | — |

### Provas

- Offline: cenários "referências e complementos (RM-007)" e C13/C14 em `test/scenarios`, `demand-message.classifier.spec.ts`, `project-task.entity.spec.ts` (revise, supersede, withdraw), `operation-access.hook.spec.ts` (retirada durante a execução e depois de retomar), testes do Atlas reescritos para a regra nova.
- SQL real: `demand-message-activities.migration.integration.spec.ts` contra Postgres 16 descartável (valores novos e migração repetível).
- Não validado: agente real tentando escrever no repositório retirado; o worker gravando a tarefa ao mesmo tempo que a retirada (a gravação do worker passa pelo `lockDemand`, então deve serializar, mas não foi exercitado com banco); C06 (sincronização do Trello) fica com RM-010.

## RM-008

### Reprodução (dados fictícios)

Pedido "Implemente um filtro de distância no relatório da orbita-api" com a conta de trabalho fora do ar. Antes: `planOnWorkAccount` caía para `TaskManager.localPlan`. O plano exibido tinha **título igual à primeira frase da mensagem**, objetivo e descrição iguais ao pedido, um único critério ("Apresentar evidências do escopo solicitado e apontar pendências.") e um único item de checklist ("Conferir o resultado e registrar evidências"): serviria para qualquer pedido, e era mostrado com "aprovo CÓDIGO" como se estivesse pronto.

### Escolhas

| Decisão | Motivo | Revisão |
|---|---|---|
| Projeto profissional sem conta de trabalho: nenhuma demanda, nenhum plano, pedido guardado como pendente sem código e causa para o dono | Aceite do roadmap: "a indisponibilidade não transforma o pedido bruto em plano aprovado" | — |
| Causa resumida em quatro tipos (limite, configuração/autenticação, tempo, sem resposta), sem a mensagem do erro | A mensagem pode trazer caminho, conta ou trecho de prompt; o log `project.planning.unavailable` guarda o erro serializado | — |
| Auditoria, operação só de cartão, aprovação legada e projeto pessoal confidencial continuam com o plano local | Não chamam modelo por desenho (escopo já definido, menor privilégio, sem saída de dado); a auditoria local é de leitura, só nos repositórios pedidos, sem etapa de implementação | — |
| Ferramentas do Atlas na conta de trabalho continuam as de leitura (Trello: listas, cartões, etiquetas; tbfernandes: sprints, tarefas, metas, marcos) | Já eram o mínimo para planejar; nenhuma escrita | — |
| `maxTurns: 2` do Atlas mantido | O roadmap pede medir antes de mudar e a medição exige o modelo real (pago). Com ferramentas, 2 turnos permitem uma consulta e a resposta; se o eval mostrar plano incompleto, subir para 4 | **medir com autorização** (`npm run agents:eval`) |

### Provas

- Offline: C19 em `test/scenarios` (bloqueio, causa sem vazar o erro, retomada na conta de trabalho), teste do Atlas reescrito ("blocks with the cause when it is unavailable"), C04/C07/C11 seguem passando.
- Não validado: conta de trabalho real indisponível (Claude/Codex) e o consumo da conta de trabalho por plano.

## RM-009

### Contrato

O Atlas devolve, além das tarefas, campos da demanda inteira (todos opcionais, para saídas antigas continuarem válidas): `repositories`, `outOfScope`, `assumptions`, `complexityReason` e `estimatedCostUsd` (`null` = desconhecido). Passos são o `checklist` de cada tarefa e verificações são os `acceptanceCriteria`. O backend completa conta, projeto, código, revisão, autor e orçamento; o modelo não concede nada por esses campos.

### Validação (`findPlanContractViolations`)

| Regra | Causa mostrada |
|---|---|
| Repositório que não é do projeto (ou, numa auditoria, que não foi pedido) | `repositório fora do escopo autorizado: X` |
| Operação de leitura (auditoria, revisão) com tarefa feature, bug, refactoring, infrastructure, technical_debt, improvement ou testing | `tarefa de escrita numa operação só de leitura: título` |
| Documentação com tarefa que não é documentation ou research | `tarefa fora da documentação: título` |
| Tarefa sem critério com pelo menos 12 caracteres e que não seja genérico ("funcionar bem", "ok") | `tarefa sem critério de aceite verificável: título` |
| Nenhum passo no checklist da demanda | `checklist vazio` |

As regras antigas (`validatePlan`: até 6 tarefas, refs, dependências sem ciclo, prazo ISO, agente disponível) continuam e entram na mesma lista.

### Escolhas

| Decisão | Motivo | Revisão |
|---|---|---|
| Uma correção do modelo (`MAX_PLAN_CORRECTIONS = 1`) com as causas no pedido, depois recusa controlada sem demanda | "Correção limitada pelo orçamento": cada chamada já tem o teto `AGENT_MAX_BUDGET_USD` do runtime; uma segunda chamada no máximo dobra o custo do planejamento | — |
| Repositórios efetivos = declarados ∩ permitidos (permitidos = os da auditoria pedida ou os do projeto); sem declaração, todos os permitidos | O backend decide o escopo; o modelo só pode estreitar | — |
| Complexidade e autorização específica continuam separadas: a complexidade vem do plano, a autorização específica de `requiresSpecificApproval` (deploy, push, exclusão, pagamento, envio externo) | Um envio curto pode ser simples e ainda exigir "aprovo CÓDIGO" | — |
| Custo mostrado como desconhecido quando o modelo não estima; o teto por tarefa vem de `PROJECT_TASK_BUDGET_USD` | Política de custo configurada no sistema, sem número inventado | — |
| No máximo 2 perguntas por rodada (o prompt pede uma) | "Uma única pergunta objetiva quando possível" | — |
| Detalhes da demanda (`outOfScope`, `assumptions`, `risks`, complexidade, custo) em `plan_revisions.details` (jsonb, nulo nas revisões antigas) | O cartão mostra a mesma revisão que o WhatsApp sem colunas novas em `project_tasks`. A coluna entrou na migração `2026122200000`, que ainda não foi aplicada em lugar nenhum | **para revisão** antes do deploy |
| Plano local de operação de leitura (revisão incluída) sai como `research` | Senão o próprio plano local seria recusado pela regra de leitura | — |

### Provas

- Offline: `plan-contract.validator.spec.ts`, cenários "plano estruturado (RM-009)" em `test/scenarios` (C04, C24 com correção que falha e que resolve, checklist vazio, mesma revisão no WhatsApp e no cartão, leitura que continua leitura).
- SQL real: `plan-revision.typeorm.repository.integration.spec.ts` com `details` contra Postgres 16 descartável.
- Não validado: o modelo real preenchendo os campos novos e respondendo à correção (eval pago).

## RM-010

### O que o James recebe

`AtlasService.demandStatus(requesterId, text, scope)` monta uma linha por demanda (tarefa principal) dos projetos visíveis na rodada, com o mesmo filtro de `projectNames`: projeto do escopo, ou só os não protegidos quando a rodada não tem projeto. Cada linha traz:

- código e título;
- estado da tarefa no NOUS;
- última revisão do plano e se foi aprovada;
- último evento do diário (`task_activities`, mais recente por tarefa);
- bloqueio;
- próxima ação esperada;
- situação do cartão no Trello.

O James recebe isso como seção "Estado confirmado das demandas (fonte da verdade, mais novo que o histórico)", depois do último plano e antes da mensagem nova. O prompt manda responder andamento por ela e dizer a limitação quando o dado não está lá.

### Escolhas

| Decisão | Motivo | Revisão |
|---|---|---|
| Código citado e foco (última revisão exibida ao solicitante) primeiro, depois as abertas mais recentes, até 8; fechadas só quando citadas ou em foco | "Prioridade ao código citado e ao foco; o restante por relevância e orçamento de contexto". Oito linhas cabem em poucas centenas de tokens | o limite 8 não foi medido |
| Situação do cartão separada do estado da tarefa (`card-sync-status.builder.ts`) | Item 2 do roadmap. "Criado" só com `externalReferences.trello.cardId`; "atualizado" só com `syncedVersion` igual à versão; sem id: aguardando aprovação, pendente, falhou ou desconhecido, nessa ordem | — |
| Última entrega da outbox por prefixo de chave (`trello:card-sync:<taskId>:`), via `OutboxService.findLatestDelivery` | A chave já tem a versão no fim; o prefixo pega qualquer versão. Curingas do LIKE são escapados | — |
| Só o dono recebe o estado | Igual a `projectNames` e `recentPlan`: convidado não fala de projetos | — |
| Projeção calculada a cada rodada, sem cache | Leituras indexadas por projeto e tarefa. O custo de tokens da seção entra em RM-022 | — |

### Fora do escopo desta tarefa

- O James continua decidindo sozinho a resposta. Se ele ignorar o estado e repetir o histórico, só o eval pago mostra (RM-016).
- O cartão importado de outro quadro continua com o estado do NOUS. A leitura ao vivo do Trello não entrou: precisaria da API real.

### Provas

- Offline: cenários "estado real para o James (RM-010)" e "saída da fase 2" em `test/scenarios`; `card-sync-status.builder.spec.ts`; teste do prompt em `conversational.agent.spec.ts`.
- SQL real: `outbox.typeorm.repository.integration.spec.ts` (prefixo e escape de curingas) contra Postgres 16 descartável.
- Só com mocks: `TaskActivityTypeormRepository.findLatestByTask`, uma consulta simples ordenada por `created_at`.

## RM-011

### Contrato

O modelo devolve `intent`, `reply`, `projectSlug`, `demandCode`, `note` e, só em `consult`, `specialist` e `question`. Em `request` sem projeto vem também `development`. As intenções são as do anexo B, em `conversation-intent.enum.ts`.

O `ConversationalAgent.execute` passa a saída por `resolveConversationDecision`, uma função pura. Todo consumidor recebe a mesma decisão já validada: o caso de uso, os evals e o harness. Ela traz a intenção e os campos novos, mais a rota no contrato antigo (`action`, `projectIntent`, `approvesPlan`).

| Intenção | Rota |
|---|---|
| `chat`, `question`, `idea` | resposta, sem efeito (pergunta não aprova, não descarta e não guarda nota) |
| `status` | Atlas `query` com projeto da lista; sem projeto, resposta pelo "Estado confirmado" (RM-010) |
| `request` | Atlas `plan` com projeto da lista; fora dos projetos, plano do James |
| `refine` | Atlas `plan` com projeto, código ou plano pendente do Atlas; plano revisado do James quando o plano em discussão é dele; senão, pergunta |
| `approve` | aprovação do plano em discussão, com a nota; sem plano, pergunta (ou Atlas, se vier um alvo) |
| `cancel` | descarta o plano em discussão; com código, Atlas; sem nada, pergunta |
| `resume` | Atlas com alvo; sem alvo, pergunta |
| `consult` | especialista; sem especialista, resposta |
| `restart` | reinício (o caso de uso continua conferindo o dono) |

### Escolhas

| Decisão | Motivo | Revisão |
|---|---|---|
| A rota antiga (`ConversationActionEnum`) continua como tipo interno | O roadmap pede compatibilidade temporária. Nenhuma decisão do James é persistida (só o texto do plano pendente), então a compatibilidade é de código, não de dados. O roteamento central e a retirada das classificações concorrentes são RM-012 | — |
| Projeto sugerido fora de `projects` vira pergunta; sem lista (quem não é o dono), o projeto é ignorado | "Valide códigos e projetos na fonte": a lista vem do backend | — |
| `demandCode` só passa no formato `ABC-001`; a existência é conferida pelo Atlas | O resolvedor não tem acesso ao banco | — |
| `pendingProjectPlan` no input diz se o plano em discussão é do Atlas | Ajuste sem código precisa ir para quem montou o plano | — |
| Saída inválida (`isInvalidStructuredOutput`, agora em `agent-kit/domain`, compartilhado com o classificador de falhas) vira pergunta sem escrita | "A saída inválida é tratada sem escrita" | — |
| Em dúvida entre intenções com efeitos diferentes, o prompt manda escolher `question` | Menor efeito | — |

### Divergências com o roadmap

- Itens 1 e 2: `knowledge/conversational/personality.md` já existia, e as regras globais não tinham mais as obrigações citadas (repetir o plano, confirmar pedido simples, mandar toda dúvida para projeto). Restavam no prompt antigo "responda pelo último aviso de andamento", que contradizia RM-010, e "status e andamento são `project`". Os dois saíram. A personalidade ganhou a regra de não presumir fatos da vida do dono. A comunicação passou a proibir nomes de arquivo do sistema, modelos e filas.
- O carregador já removia ids repetidos (`FindKnowledgeByIdsUseCase`). O teste confere a lista do James.

### Provas

- Offline com o agente real e o runtime simulado:
  - `conversation-decision.resolver.spec.ts`, com as intenções e as validações;
  - `conversational.agent.spec.ts`, com o prompt, o conhecimento e a rota;
  - três casos em `handle-conversation-message.use-case.spec.ts`: ajuste com código vai ao Atlas, projeto desconhecido vira pergunta, saída inválida não grava nada.
- Não validado: a qualidade linguística e a escolha de intenção no modelo real. O `agents:eval:james` (pago) agora registra também `intent`; o dataset v1 continua pontuando pela rota.

## RM-012

### Caminho único

```
mensagem
  → comandos completos (texto inteiro, sem citação): routeBeforeInterpretation + Atlas.handle(commandsOnly)
  → James (intenção) → resolveConversationDecision (RM-011)
  → routeConversation → uma rota: ATLAS_APPROVAL | ATLAS_LEGACY_PLAN | ATLAS_PROJECT | ATLAS_COMMAND | ATLAS_PROPOSAL | BLOCKED | APPLY
  → followRoute (um efeito) ou applyDecision (plano do James, execução aprovada, descarte, especialista, reinício)
```

### O que saiu e o que ficou

| Antes | Agora | Por quê |
|---|---|---|
| Plano antigo do James era reinterpretado antes do James por regex sobre a mensagem (`sim`, `ajuste`, `mude`, `dentro`, `verifique`, `prefiro`) | Só a frase fixa de aprovação passa antes do James. Ajuste em texto livre vai pela intenção `refine` ou `approve` | Item 3: retirar regex que reinterpretam linguagem livre |
| `resumeCommand` aceitava "retoma CÓDIGO" em qualquer ponto do texto | Precisa começar a mensagem, sem pergunta e sem aspas. "Pode retomar a ORB-003" chega ao Atlas como `retoma ORB-003` pela intenção `resume` | Item 1: nunca disparar por substring em citação ou documento |
| Desistência em texto livre de um plano do Atlas só limpava a conversa (a demanda ficava esperando aprovação) | Intenção `cancel` vira `cancela` no Atlas, que descarta a demanda pendente | Um caminho com efeito coerente |
| `approvesPlan` (campo do modelo) aprovava mesmo com outra ação | Só a rota `execute` aprova. O campo saiu do contrato, do resolvedor, do scorer e do harness | Item 4: retirar leitores antigos |
| — | Aprovação que cita código diferente do plano em discussão é bloqueada e explicada | Item 3: conflito bloqueia a ação de risco |

Ficam, por serem validação de domínio e não leitura de intenção:

- `classifyRequest` e `TaskManager.classify`, que dão a operação, ou seja, permissão de leitura ou escrita;
- `findWithdrawnRepositories`, que lê o repositório retirado;
- a detecção de credenciais;
- `classifyDemandMessage`, que separa nota, ajuste e retirada dentro de `refine`.

O último é o próximo a sair, quando o James devolver o subtipo do ajuste. `development` continua no `AtlasTurn` com o sentido "pedido de plano", nunca categoria: a operação sai do texto no Atlas, e C07 prova que um pedido sem verbo pergunta antes de criar.

### Modo de observação

`evals/datasets/james-intents.v1.route-fixtures.json` traz a interpretação candidata de cada caso do dataset v1. `evals/james-intent.route-comparison.spec.ts` passa cada uma pelo resolvedor e pelo roteador reais, sem efeitos, e confere que o efeito está entre os aceitos. Os 15 casos mantêm o efeito.

C29 está com `chat` porque é a leitura certa. Se o modelo disser `approve`, a rota aprova: essa é a falha conhecida que RM-013 resolve, prendendo a aprovação ao plano.

### Provas

- Offline:
  - `conversation.router.spec.ts`;
  - teste de citação em `project-management.spec.ts`;
  - cenários "roteamento central (RM-012)";
  - o spec de comparação;
  - os testes antigos de plano legado, ajustados para a regra nova (o ajuste em texto livre chama o James uma vez; a frase fixa segue direto).
- Não validado: a escolha de intenção no modelo real (eval pago).

## RM-013

### Regra

Uma aprovação sem código só vale para o pedido de aprovação vigente. `isApprovalRequestOpen` (conversations) olha a última mensagem do James. O pedido segue aberto se ela:

- é o plano pendente;
- pede a aprovação (`pode/posso seguir|começar|executar|implementar|mandar` ou `aprovo CÓDIGO`);
- não termina em pergunta.

Se o James perguntou outra coisa, o pedido está fechado. A regra vale nos dois caminhos:

- no atalho determinístico (`isExplicitApproval` antes do James);
- na rota `execute` do James (`routeConversation`), que passa a devolver `BLOCKED` com a confirmação curta: "Esse “sim” era pra aprovar o plano X? Se for, manda “pode seguir”…".

Isso resolve C29 mesmo quando o modelo erra a leitura. O cenário que prova isso usa `james.approve()` depois de "quer ver um resumo?".

### Decisões (para revisão)

- **A janela de 6 mensagens saiu.** Muitas mensagens depois, sem outra pergunta aberta, o plano que não mudou continua aprovável (C28). Antes, ele deixava de ser aprovável só pela contagem.
- **Pergunta = termina em "?"** (com até 3 caracteres depois, por emoji). É uma heurística sobre o texto do próprio James, não sobre o do usuário. Uma resposta do James sem "?" mantém o pedido aberto, o que pode ser permissivo se ele fizer uma pergunta sem pontuação. O custo do erro, nesse caso, é o comportamento anterior. A alternativa seria guardar o "último pedido em aberto" como estado estruturado na conversa (o James devolveria `awaitingAnswer`). Isso muda o contrato do modelo e exige eval pago, por isso não fiz.
- **Método de aprovação na revisão:** `approval_method` (`code` | `implicit`) entrou na migração não lançada 2026122200000, como o `details` em RM-009.
- **A nota do aceite** ("sim, já temos o token") vem do campo `note` do James e vira atividade `NOTE_ADDED` ("Nota da aprovação: …"). Se `redactSecretText` alterar o texto, a nota não é guardada. A aprovação segue, porque a nota não muda o escopo.

### O que já existia e foi conferido (itens 4 a 6)

- Ações protegidas (deploy, push, exclusão, pagamento, envio a terceiros) exigem `aprovo CÓDIGO`: `TaskManager.identify(...).specific` em `ProjectExecutionService.approve` (C26).
- Versão: `isApprovalOlderThan` recusa uma aprovação anterior à revisão exibida (C22, RM-006). Conflito de código bloqueia (RM-012).
- Nota informativa x mudança executável: `classifyDemandMessage` e a mudança de escopo, que gera revisão nova e exige nova aprovação (RM-007).
- Transição atômica: `lockDemand` com o estado esperado e dedupe da fila e do evento (C20, quatro cenários). O worker revalida o escopo vigente antes de efeitos (`confirmCard` e digest, RM-005).

### Provas

- `approval-request.policy.spec.ts`;
- `conversation.router.spec.ts` (C29 e nota);
- cenários C05 com nota e com credencial, método `code`, e C29 com o modelo errando a leitura;
- C29 virou `it`;
- a comparação de observação com C29 em `approve`, que bloqueia;
- integração no Postgres de `plan_revisions` com `approval_method` (3/3, banco descartável).

## RM-014

### Quatro situações distintas

| Situação | Comando | Efeito |
|---|---|---|
| Rascunho em discussão | "cancela" / desistência (intenção `cancel`) | Descarta a proposta; nada foi executado |
| Tarefa aprovada na fila, ou bloqueada | `cancela CÓDIGO` | Cancela na hora. `confirmCard` lança `ExecutionCanceledError` e o worker encerra a execução como falha "Cancelada pelo proprietário", sem nova tentativa |
| Execução em andamento | `cancela CÓDIGO` | Grava a atividade `canceled` (pedido de parada). Depois de cada etapa, `validateNotCanceled` impede a próxima, e `finishCancellation` leva a tarefa a bloqueada e depois a cancelada. A resposta diz até onde foi |
| Excluir o que já foi feito | — | Não existe por comando de cancelamento. Exige pedido e autorização próprios (ação protegida) |

### Decisões (para revisão)

- **Pedido de parada como atividade, sem coluna nova.** O valor `canceled` de `task_activity_type_enum` existia desde a primeira migração e não era usado. O worker faz uma consulta de atividades por etapa (poucas linhas por tarefa).
- **A parada é cooperativa, não aborta o agente.** A etapa em andamento (por exemplo, o Developer escrevendo) termina, e só então a execução para. Interromper o SDK no meio deixaria arquivos pela metade, sem registro no diário.
- **Em execução não vai direto para cancelada:** passa por bloqueada. A tabela de transições (`kanban.md`) não foi alterada.
- **O cartão do cancelado agora é sincronizado.** O handler já arquiva cartão de tarefa cancelada, mas o cancelamento antigo só salvava a tarefa (`tasks.save`) e o cartão ficava aberto no quadro.
- **Retomada recusada** em quatro casos, cada um com sua mensagem:
  - concluída: trabalho novo vira plano novo;
  - cancelada;
  - parando: cancelamento pedido;
  - não bloqueada.

### O que já existia e foi conferido

- **Item 3:** a retomada usa o diário. `RequeueTaskUseCase` mantém o mesmo id de execução. Efeito incerto vira `UncertainStepError` e o dono reconcilia (RM-002/PR #5).
- **Item 4:** o classificador de falha separa falha temporária, limite de uso, credencial e falta de dado. Há no máximo `MAX_AUTOMATIC_RETRIES` tentativas automáticas, só com diário, e o id lógico se preserva.
- **Item 5:** `restart` é ação própria do James, só para o dono, e passa por `RestartApplicationUseCase`. A retomada vai para o Atlas (`ATLAS_COMMAND`, RM-012).

### Provas

- Cenários "cancelamento e retomada (RM-014)":
  - C31 nas duas ordens;
  - fila;
  - concluída;
  - retomada ≠ reinício.
- `execute-task.use-case.spec.ts`:
  - parada depois do Developer: o Reviewer não roda, sem falha nem nova tentativa;
  - execução cancelada na fila não começa.
- `project-management.spec.ts`: cancelamento cooperativo e retomada recusada enquanto para.
- Os cenários de queda (C10, C21, C23) continuam passando.
- Não validado: um worker BullMQ real com Postgres. A concorrência é provada com o lock simulado do harness, que imita o `SELECT … FOR UPDATE`.

## RM-015

### Eventos por classe

| Classe | Exemplo | Vai ao WhatsApp? |
|---|---|---|
| Interno | dúvida técnica Developer → Supervisor e a resposta | Não. O Slack/registro de agentes recebe o texto fixo "Preciso de uma decisão técnica" / "Decisão técnica enviada" |
| Progresso material | plano inicial, arquivos alterados, revisão | Sim, um aviso por etapa nova (os retomados do diário não repetem) |
| Decisão necessária | perguntas bloqueantes, terceira dúvida técnica | Sim, uma mensagem com a pergunta |
| Impedimento | bloqueio por falha | Sim (`buildAwaitingOwnerText`, RM-002) |
| Resultado | mensagem final | Sim, uma vez (dedupe da outbox da conversa, C21) |

### Decisões (para revisão)

- **Limite de 2 dúvidas técnicas** (`MAX_TECHNICAL_QUESTION_ROUNDS`). Antes era 1, e a segunda dúvida derrubava a tarefa com "Dúvida técnica persistiu". Agora a terceira vira decisão do dono: o workflow termina com `blockingQuestions` e o registro do projeto passa a bloqueada, com a pergunta. Cada rodada custa uma chamada ao Supervisor (`AGENT_SUPPORT_MODEL`).
- **A pergunta do Developer vai como ele a escreveu.** Pode ser técnica demais para o dono, mas reescrever custaria uma chamada ao modelo por evento, o que o item 4 proíbe. Se o texto não servir, o dono responde ou cancela.
- **Rótulos:** o relatório só mostra o agente responsável quando a consulta filtra por agente ("o que o developer está fazendo"). `describeTask`, que vai como pedido ao agente, continua com prioridade e agente: não é texto ao dono.
- **"Já estou começando e te aviso a cada etapa" saiu** do aviso de plano. Só anunciava intenção, e cada etapa já gera o próprio aviso.

### Provas

- `task-execution.workflow.spec.ts`: três dúvidas dão três chamadas ao Developer, a decisão do dono e um único "Plano montado", com o construtor real de avisos.
- `execute-task.use-case.spec.ts` (C32): dois avisos ao todo (plano e decisão), um registro bloqueado, sem falha.
- `task-status-label.builder.spec.ts`.
- C03 com conteúdo proibido.
- Não validado: o texto real que o modelo escreve nas dúvidas.

## RM-016

- **Escolha entre dois planos pelo código, não por resposta citada (divergência do percurso 2).** A mensagem que chega do WhatsApp não traz a mensagem citada. "pode seguir com a ORB-001", com o plano mais recente sendo de outro projeto, cai na regra de RM-007: código de outro projeto que o da rodada pede esclarecimento antes do James. Nada é aprovado. O dono confirma com `aprovo ORB-001`. Para levar a citação, seria preciso extrair o `contextInfo.stanzaId` do Baileys e ligar ao plano exibido. Fica como proposta, não implementada. **Para revisão.**
- **A mensagem de conflito do roteador agora diz o comando exato** (“aprovo CÓDIGO” com o código citado), em vez de "o código certo".
- **O eval pago não foi rodado.** O comando ficou registrado em `saida-fase-3.md` §4. A qualidade real do James fica pendente, separada da prontidão local.
- **A reconciliação do anexo E é procedimento, sem consulta ao banco real.** O banco tem dados profissionais, e a tarefa pede só leitura autorizada. Os códigos do documento são fictícios (`ORB-0xx`).

## RM-017

- **Tabela nova `user_directives` no módulo conversations, criada pelo `DB_SYNCHRONIZE`** como as outras do módulo (que não tem migrações). Com synchronize desligado em produção, a tabela, o enum `memory_account_enum` (nome final desde RM-018) e o índice único parcial `idx_user_directives_owner_id_account_scope_key` (WHERE `superseded_at IS NULL`) precisam ser criados antes de ativar. **Para revisão.**
- **Chaves fechadas** (`response_length`, `response_format`, `tone`, `language`, `address`). Preferência fora da lista é recusada. Ampliar a lista é mudança de código revisada, não algo que a conversa faça. **Para revisão.**
- **Recusa por padrão de texto** no valor: aprovação, autorização, permissão, "sem perguntar/confirmar", push, deploy, merge, apagar/excluir, senha, token, credencial, segredo, chave, regra, instrução, ignorar, sudo, admin, executar. Pode recusar uma preferência legítima que use essas palavras (ex.: "chave" num sentido inocente). Erra para o lado seguro. **Para revisão.**
- **Isolamento:** a rodada pessoal lê só preferências ditas em rodada pessoal; a de trabalho lê as de trabalho e as gerais pessoais (estilo vale nos dois). Se a de trabalho e a pessoal tiverem a mesma chave, vale a de trabalho; projeto vence global. **Para revisão.**
- **Escopo de projeto só quando ele disser** ("só nesse projeto"). Dita numa rodada de trabalho sem essa ressalva, vira geral da conta de trabalho, não da pessoal.
- **Exceção pontual não é gravada** (`durable: false` cai no resolvedor). A precedência "mensagem atual antes da preferência" está no prompt do James, que recebe as preferências numa seção própria dizendo que não mudam permissões.
- **Só o dono** registra e recebe preferências; quem não é o dono nem passa pela memória.
- **Falha da memória:** leitura vira contexto vazio (log `memory.unavailable`); gravação vira aviso ao dono de que não ficou registrada.

## RM-018

- **Agente novo pequeno, `conversation-summarizer`** (sem ferramentas, modelo econômico, papel de conversa para usar a mesma conta do James). Nenhum agente existente resume conversa: o James tem ferramentas e um contrato de decisão, e o Finalizer escreve o fim de tarefa. **Para revisão.**
- **Decisões ditas na conversa vêm do próprio James** (campo `memoryFact`), sem chamada extra. O backend só grava se a mensagem é do dono e o texto passa pela política da memória (sem autorização, sem segredo).
- **Gatilho por limite do histórico:** resumo quando pelo menos 10 mensagens saíram da janela de 20, até 60 por lote, um lote por vez no processo, depois da resposta. Uma conversa antiga recupera o atraso aos poucos (um lote por turno). **Para revisão.**
- **Marca de processamento por conversa** (a última mensagem do lote). Um lote sem nada visível em escopo conhecido grava só a marca (resumo vazio, que não entra no prompt). Mensagens no mesmo milissegundo da marca podem ficar de fora (caso raro, aceito).
- **Escopo do resumo e do fato:** projeto protegido tem escopo próprio na conta dele (trabalho ou pessoal confidencial). O resto é o global pessoal. A rodada pessoal não lê nada de projeto protegido, e a de trabalho não lê o global pessoal. Diferente das preferências (RM-017), que levam o estilo pessoal ao trabalho. **Para revisão.**
- **Hipótese:** fato que o dono não confirmou (segundo o resumidor) vira hipótese. Fica guardada para RM-019 explicar de onde veio, mas não entra no prompt nem substitui decisão.
- **Estado ilegível:** a falha em `demandStatus` não derruba mais a conversa. O James recebe "Indisponível agora" e a memória fica fora do prompt, para nenhuma ação se basear em resumo antigo.
- **Documentation:** registra decisão técnica só onde o repositório já tem registro de decisões. Sem esse lugar, devolve `decisionProposals`, que viram pergunta ao dono na mensagem final. Não cria pasta de ADR por conta própria.
- **Tabelas novas `memory_facts` e `conversation_summaries`** (e os enums `memory_account_enum`, que agora também é o de `user_directives`, e `memory_fact_kind_enum`) seguem o `DB_SYNCHRONIZE` do módulo. Com synchronize desligado, criar antes de ativar.

## RM-019

- **Esquecer em dois passos, com código.** A política de confirmação existente é o comando exato (`aprovo CÓDIGO`); aqui é `esquece #código`, reconhecido antes do James e só do dono. O James nunca apaga nem diz que apagou. Corrigir não pede confirmação porque não destrói nada (a versão antiga fica como substituída). **Para revisão.**
- **Esquecer apaga todas as versões do item** (a vigente e as substituídas da mesma chave ou assunto no escopo), porque "esquece isso" costuma valer para o assunto inteiro. **Para revisão.**
- **O que é apagado e o que fica:** sai a memória (linhas de `user_directives` e `memory_facts`) e o texto dos resumos ligados (por origem `summary:` ou por cobrir o momento da mensagem de origem). A mensagem de origem sai do contexto dos agentes por lápide, mas continua em `conversation_messages`. Tarefas, planos, aprovações, atividades, cartões, arquivos e telemetria não mudam. **Para revisão.**
- **Lápides guardam só impressão digital** (sha256 de conta, escopo, assunto e enunciado normalizados; ou o id da mensagem). Bloqueiam a reimportação pelo resumo do mesmo enunciado no mesmo escopo. Uma paráfrase diferente feita pelo resumidor ainda passaria. Por isso a mensagem de origem também sai dos resumos futuros. Declarar de novo explicitamente continua valendo (é uma declaração nova do dono).
- **Origem `message:<id da mensagem gravada>`** em vez de `whatsapp:<id do WhatsApp>` (vale para RM-017 e RM-018, ainda não liberados). Permite mostrar a data, achar os resumos que cobrem a mensagem e tirá-la do contexto.
- **Conversas sobre a memória ficam fora do contexto dos agentes** (pedido e resposta). Assim, uma listagem com algo depois esquecido não volta pelo histórico nem pelo resumo. As próximas referências usam o código ou o assunto.
- **Memória desligada não impede consultar nem apagar** o que já está guardado: o dono sempre pode limpar. Corrigir (gravar valor novo) é recusado com aviso. **Para revisão.**
- **"Outro canal autorizado":** hoje só o WhatsApp do dono tem memória. A API (`POST /tasks`) não lê nem grava. O caso fica registrado como não aplicável.
- **Tabela nova `memory_tombstones`** (e o enum `memory_tombstone_kind_enum`) pelo `DB_SYNCHRONIZE`. Criar antes de ativar se o synchronize estiver desligado.

## Saída da fase 4

- **O foco herdado vem de todas as mensagens.** As conversas sobre a memória ficam ocultas para o James. Com o foco calculado só sobre as visíveis, um `esquece #código` logo depois de uma listagem pessoal herdava o projeto de trabalho anterior e apagava um item dele. Agora a lista filtrada serve só para o prompt.
- **C08 e C09 estavam com a fase errada** em `cenarios.md` e `saida-fase-3.md` ("fases 6 e 4"). Pelo roadmap, C08 é RM-027 (fase 7) e C09 é RM-023 (fase 5). Corrigido.
- **O dataset do eval do James não tem casos de memória** (preferência, decisão, pedido de memória). Medir a fase 4 com o modelo real exige acrescentar esses casos numa versão nova do dataset antes de rodar. Fica para quando o eval pago for autorizado. **Para revisão.**

## RM-020

- **Relatório por CLI, não visão no banco.** Uma visão exigiria migração e tocaria o banco real. O CLI (`costs:report`) roda as mesmas consultas numa transação `READ ONLY`, e o SQL fica num único arquivo versionado, que pode ser copiado para o `psql`. **Para revisão.**
- **Amostra por início da execução** (`started_at` na janela). Um job que atravessa a borda da janela aparece só com as execuções de dentro, e é isso que faz a reconciliação ser exata. Para ver o custo inteiro de um job, use uma janela que o cubra.
- **Sessão retomada conta pela diferença.** O SDK documenta que `total_cost_usd` e `modelUsage` de uma sessão retomada já trazem as rodadas anteriores. Hoje nenhum fluxo do NOUS retoma sessão (ninguém passa `sessionId`), então a regra é preventiva. Sem a execução anterior para descontar, o custo vira desconhecido.
- **Retorno do Reviewer = Developer logo depois de um Reviewer.** Uma nova tentativa do Developer depois de falha não conta como retrabalho de revisão.
- **Custo por tarefa concluída inclui o custo das falhas** (custo total ÷ concluídas). Os custos de concluídas e de incompletas também aparecem separados.
- **`maxTurns` do Supervisor: o SDK não é a causa provável.** Com API falsa, o limite foi respeitado (3 → 3 chamadas, 15 → 15), e `num_turns` vem como limite + 1 no corte. O p90 de 35 da auditoria precisa ser relido no banco real por `turnLimits`, que agrupa pelo `maxTurns` gravado em cada execução. A explicação mais provável são execuções anteriores ao PR #6. **Para revisão** (rodar o relatório nas janelas antes e depois do PR #6).
- **O relatório não foi rodado no banco real.** A instrução foi não mexer no banco, e o resultado traria códigos e custos de projetos profissionais. Não há números reais nesta entrega.

## RM-021

- **Divergência encontrada.** O `CLAUDE.md` diz que o Developer de código e o Documentation usam o `ANTHROPIC_MODEL`. Mas o `routeAccount` aplicava a complexidade do plano a todo papel: um plano `low` mandava o Developer para o `AGENT_ECONOMY_MODEL` (haiku) e um `medium` para o `AGENT_STANDARD_MODEL`. Isso valia desde que o Atlas passou a informar complexidade (RM-009). O roadmap pede trocar o Developer só em experimento separado. Agora ele e o Documentation ficam no principal, e o experimento (`AGENT_DEVELOPER_MODEL_BY_COMPLEXITY`, desligado) chega no máximo ao `AGENT_STANDARD_MODEL`, nunca ao econômico. **Para revisão.**
- **"Mapeamento que força todo desenvolvimento a alta complexidade."** Ele só vale quando o plano não informa complexidade, como em tarefas antigas ou planos sem contrato. É a política conservadora pedida para tarefas legadas e foi mantido. A complexidade e o motivo já ficam na revisão do plano desde o RM-009 (`plan_revisions.details`).
- **Risco separado de esforço.** `ExecutionPolicy.externalEffect` vem do `specific` da operação, o mesmo critério da aprovação específica (deploy, publicar, excluir, pagar, enviar a terceiros). Só em projeto profissional ele mantém Supervisor e Reviewer no principal ("política de risco da conta"). Em projeto pessoal, um envio simples continua no intermediário. A autorização desse efeito continua na aprovação e nos hooks, não no modelo. **Para revisão.**
- **Sem `AGENT_SUPPORT_MODEL`**, o Supervisor cai no `AGENT_STANDARD_MODEL`, como antes, e o Reviewer no principal. O caminho antigo que mandava o plano ao econômico em complexidade baixa saiu.
- **Definições econômicas** (James, especialistas, pesquisa, envio de texto, resumidor) ficam no econômico, salvo complexidade alta, independentemente da política. Antes, uma complexidade `medium` do escopo as subia ao intermediário.
- **Desligar:** `AGENT_MODEL_POLICY=principal` põe todo papel técnico no `ANTHROPIC_MODEL`. Isso serve de linha de base para comparar.
- **Registro:** `metadata.modelDecision` (`policy`, `complexity`, `reason`) e `metadata.fallbackReason` (`claude_quota_exhausted` quando cai no Codex, na mesma conta, com o mesmo orçamento e as mesmas permissões). Nenhum modelo reduz controle de autorização: conta, aprovação e lista profissional são checadas antes da escolha, com as duas políticas (teste).
- **Comparação com a linha de base não feita.** Ela exige o relatório do RM-020 no banco real, por classe de tarefa e com janelas antes e depois. Os indicadores a observar são aceite na primeira revisão, defeitos, duração, falhas e custo.

## RM-022

**Medição do contexto fixo** (system prompt + conhecimento, em caracteres; tokens ≈ caracteres ÷ 4), em 22/12/2026:

| Agente | Prompt | Conhecimento | Total | ≈ tokens |
|---|---|---|---|---|
| James | 8.395 | 14.632 | 23.027 | 5,8 mil |
| Resumidor | 694 | 7.365 | 8.059 | 2,0 mil |
| Supervisor | 3.368 | 10.659 | 14.027 | 3,5 mil |
| Developer (código) | 3.922 | 25.055 | 28.977 | 7,2 mil |
| Developer (pesquisa) | 227 | 11.627 | 11.854 | 3,0 mil |
| Developer (envio de texto) | 309 | 9.997 | 10.306 | 2,6 mil |
| Reviewer | 1.091 | 27.591 | 28.682 | 7,2 mil |
| Documentation | 890 | 10.659 | 11.549 | 2,9 mil |
| Finalizer | 664 | 9.997 | 10.661 | 2,7 mil |
| Learning Path Architect | 4.522 | 13.291 | 17.813 | 4,5 mil |
| Study Guide | 2.670 | 13.291 | 15.961 | 4,0 mil |
| Masters Advisor | 2.598 | 13.291 | 15.889 | 4,0 mil |
| Atlas planejando | 3.971 | 27.103 | 31.074 | 7,8 mil |
| Atlas respondendo | 1.467 | 15.066 | 16.533 | 4,1 mil |

O teto de cada agente fica em `agent-context.footprint.spec.ts` (medido + ~10%). Para subir um teto, registre o motivo aqui.

- **O conhecimento de planejamento do Atlas não virou skill.** O Atlas planejando roda sem ferramentas e com `maxTurns: 2`, e todo planejamento usa esse conteúdo. Abrir skill exigiria a ferramenta `Skill` e turnos a mais, então não há economia demonstrável. O que o roadmap pede, "conversa curta não carrega planejamento completo", já valia: o Atlas respondendo, o James e o resumidor não carregam esses textos. Agora isso tem teste. **Para revisão.**
- **Candidatos a skill, ainda sem medição:** `engineering/clean-architecture`, `solid`, `testing` e `reliability` (≈13 mil caracteres) estão sempre no Developer e no Reviewer. Mover exige o eval pago, para conferir que os critérios obrigatórios da revisão continuam cobertos.
- **`knowledge/skills/debugging` ficou.** Nenhum agente o carrega (o Developer usa a skill `systematic-debugging`), mas o eval pago o usa como linha de base do "antes" (`evals/agent-capabilities.eval.ts`). Remover não economizaria nenhum token e quebraria a comparação. A referência só apareceu ao procurar antes de apagar.
- **Leituras do Supervisor para o Developer.** O plano ganha `readings` opcional. O workflow grava o sha256 dos arquivos citados (máx. 30, até 2 MiB, só dentro do workspace com realpath e nunca de arquivo protegido) junto com o plano, inclusive no diário da retomada. Antes de cada rodada do Developer, ele confere de novo. A economia real depende do modelo seguir a instrução e precisa ser medida com o relatório (tokens do Developer antes e depois). **Para revisão.**
- **Saída grande.** No Codex, `RunCommand` e `GitCommand` devolvem no máximo 30 mil caracteres: começo e fim, com o total omitido. A primeira linha do `RunCommand` diz o resultado pelo código de saída. Comando morto por tempo ou por excesso de saída sai como "resultado NÃO verificado", mesmo que o texto cortado diga "passed". No Claude, o Bash é do Claude Code (corte próprio, `BASH_MAX_OUTPUT_LENGTH`, que o runtime não repassa, então vale o padrão) e o código de saída aparece no resultado da ferramenta.
- **Diretórios locais preservados e documentados** (`capabilities/README.md`):
  - `capabilities/skills` é o runtime;
  - `.claude/skills` é roteiro de projeto, lido com Read e usado também pelo Claude Code local;
  - `.agents/skills` são as skills do NestJS para agentes de código locais e nunca entram nos agentes da plataforma.

  Origem, licença e hash das skills do runtime continuam no `skills.lock.json` (`npm run skills:check`).
- **Tokens e acertos antes e depois, por tipo de tarefa, não medidos.** Isso exige execuções reais. O relatório (`costs:report`) agora mostra `skills` (quantas execuções de cada agente abriram cada skill), para confirmar pelo evento de ferramenta que as skills esperadas foram abertas.

## RM-023

- **Skills.**
  - `verification-before-completion` já existia, idêntica à de origem, em `.claude/skills/`. Lá ela é roteiro do Claude Code local e o runtime não a carrega.
  - `receiving-code-review` não existia.
  - As duas entraram em `capabilities/skills` adaptadas, na mesma versão do obra/superpowers das outras (522986d, MIT, licença já em `capabilities/licenses/obra-superpowers.txt`). As mudanças estão no `skills.lock.json`:
    - a verificação aponta para o bloco `verification` do relatório;
    - a recepção de revisão troca o "parceiro humano" e as threads do GitHub por `technicalQuestion` e `reviewResponses`, e ganha a seção "correção que quebra teste válido".

  Só o Developer de código as declara. As duas abrem sob demanda, então o contexto fixo não cresce com elas: o prompt do Developer passou de 3.922 para 4.422 caracteres, o do Reviewer de 1.091 para 1.446 e o do Finalizer de 664 para 799.
- **O relatório é declarado pelo Developer.** O backend não confere os comandos contra o que rodou de fato. A telemetria guarda só o nome da ferramenta, e guardar o comando conflitaria com a regra de não persistir input de ferramenta.
  - A garantia vem de três lados:
    - o Reviewer recebe a verificação como "afirmação" e roda build e testes de novo;
    - o código de saída diferente de zero vence o "passed";
    - relatório sem verificação nunca conta como validado.
  - No Codex, a saída do `RunCommand` já traz o código de saída (RM-022).
  - **Para revisão:** se o Reviewer deve devolver os próprios comandos e resultados, para o backend cruzar.
- **Divergência.** O critério é objetivo: o Developer contestou (`disputed`) e o Reviewer manteve um ponto no mesmo arquivo na rodada seguinte. Aí a execução para com uma pergunta ao responsável técnico, que hoje é o solicitante da task. Não há rodada extra só para discutir. A etapa fixa do Reviewer e o limite `MAX_REVIEW_ROUNDS` não mudaram. Comparar por arquivo pode juntar pontos diferentes no mesmo arquivo. Nesse caso a pergunta sai mais cedo, o que é o lado seguro. **Para revisão.**
- **Aviso anexado pelo backend, não escrito pelo modelo.** "Entrega … não aparece como totalmente validada" precisa valer mesmo se o Finalizer errar. O Finalizer recebe o aviso para não contradizê-lo e é instruído a não repeti-lo.
- **Compatibilidade.** `verification` e `reviewResponses` são opcionais no schema. Execuções antigas no diário do workflow continuam válidas e aparecem como "não totalmente validadas" se tiverem alterado arquivos. Pesquisa e envio de texto não mudaram.
- **Item 5 (rodadas, regressões e custo contra tarefas de referência) não medido.** Precisa de execuções reais. O procedimento está em `medicao-custo.md` ("Revisão e verificação").

## RM-024

- **Divergência do roteiro.** O roteiro aponta `agent_messages` como lugar da transferência. Essa tabela é do módulo `agent-communication`: mensagens determinísticas que podem ir ao Slack pela outbox, com limites próprios. Usá-la para a consulta técnica abriria um segundo caminho de execução e poderia anunciar a conversa interna no canal. A transferência fica no estado do grafo (`technicalHandoffs`), que o `WorkflowJournal` grava a cada etapa (`workflow_steps.result`). Publicar a trilha consultável é a RM-026. **Para revisão.**
- **"Revisão" = versão do plano dentro da execução** (`planVersion`, sobe a cada saída do Supervisor). A revisão aprovada da demanda (`plan_revisions`) não muda durante uma execução, e a retomada depois de nova aprovação começa outra. Dentro de uma execução normal a versão antiga não acontece, porque o grafo carimba a versão atual. A checagem protege retomadas e registros antigos e tem teste de unidade.
- **Escopo da evidência:**
  - caminhos do plano (inclusive pastas);
  - arquivos lidos pelo Supervisor;
  - arquivos alterados.

  Uma evidência fora disso recusa a transferência inteira: o grafo não corta a lista.
- **Recusa de transferência do Developer para o dono, não para o Developer.** Voltar ao Developer com "rota recusada" custaria outra execução e poderia repetir a mesma tentativa. O dono recebe a pergunta pelo mesmo caminho do bloqueio de dúvida técnica (`blocked`). **Para revisão.**
- **Saltos.** Continua valendo `MAX_TECHNICAL_QUESTION_ROUNDS` (2). A terceira dúvida vira decisão do dono, com `rejection: hop_limit` no registro. A contagem por etapa, a deduplicação e a retomada são a RM-025.
- **Esclarecimento do Reviewer.** Vai junto com a reprovação e não abre rodada extra: o Developer já ia rodar para corrigir. Esclarecimento com aprovação é ignorado.
- **O conteúdo da trilha é gravado com a mesma máscara de segredos do diário** (`redactStringValues`). A pergunta e a evidência são texto do modelo. A RM-024 não criou log novo, e nenhum log carrega esse texto.

## RM-025

- **"Etapa" = rodada do Developer** (`developer:<rodada de revisão>`). Cada rodada tem até 2 encaminhamentos (`MAX_HANDOFF_HOPS_PER_STAGE`), no lugar do antigo limite de 2 dúvidas por execução inteira (`MAX_TECHNICAL_QUESTION_ROUNDS`). O total por execução continua limitado: até 2 por rodada vezes `MAX_REVIEW_ROUNDS`, além do teto de custo do projeto. `questionRounds` continua no estado só porque faz parte da chave do diário, e trocá-la quebraria a retomada de tarefas em andamento. **Para revisão.**
- **Pergunta repetida.** O id não inclui mais o número da dúvida, então a mesma pergunta normalizada na mesma etapa tem o mesmo id.
  - Repetida depois de respondida ou recusada, não há segunda consulta: a execução para e o dono recebe a pergunta com a resposta já dada.
  - O registro original continua sendo a única resposta efetiva (H01).
  - Comportamento novo: antes, três perguntas iguais seguidas geravam duas consultas ao Supervisor. O teste C32 passou a usar perguntas diferentes, como o do caso de uso já fazia.
- **Retomada (H03).** O diário guarda o resultado de cada nó com a trilha.
  - Se o processo cai depois de gravar a resposta, o Supervisor não roda de novo, e o Developer recebe a resposta e o limite intacto.
  - Se a queda é antes da resposta, a consulta roda uma vez na retomada. O Supervisor só lê, então repetir não tem efeito externo.
  - Os testes usam o diário em memória da suíte do workflow. O SQL do diário não mudou.
- **Escopo (H04).** O critério é objetivo: a resposta do Supervisor acrescenta a `affectedPaths` um caminho fora dos aprovados (mesmo caminho ou pasta). Nesse caso a resposta vira `needs_intervention`, e a execução para com o pedido de plano revisado e aprovação. Mudança de escopo sem caminho novo (por exemplo "rode uma migração" no mesmo arquivo) depende de o Supervisor marcar `needs_intervention`, como o prompt manda, e das políticas de operação, que continuam valendo. **Para revisão.**
- **Orçamento compartilhado.** O tempo, os tokens e o `taskBudget` já eram conferidos pelo `ExecuteTaskUseCase` depois de cada etapa, antes da próxima começar. Isso também vale antes de cada salto. O teste prova que a falha nessa conferência impede a consulta. Fora de projeto (sem `trelloCardId`) não há orçamento de tarefa, só o teto por execução (`AGENT_MAX_BUDGET_USD`).
- **Custo e impacto.** Cada resposta grava `costUsd` e `executionId`, e o efeito fica em `effect`. A agregação no relatório de custo fica para quando houver dados reais. Nenhuma fila nova foi criada, e o Slack segue só como canal de mensagens determinísticas.

## RM-026

- **O que é "conteúdo útil" no canal.** Só a decisão técnica (`decision`) do Supervisor é publicada, com a pergunta e a decisão. A pergunta do Developer, a resposta com evidência insuficiente e a recusa ficam no histórico interno: sozinhas não mudam nada para quem acompanha o cartão. Impedimento, mudança de escopo e entrega continuam saindo pelas etapas que já existiam (`blocked`, `developed`, `completed`). **Para revisão.**
- **Projeto profissional ou confidencial.** A decisão fica interna, sem Slack e sem comentário no cartão. O critério é o mesmo `TaskManager.sensitive` que já protege o restante do projeto. As etapas antigas (plano, desenvolvimento, conclusão) seguem como antes, porque mudar isso está fora da RM-026. **Para revisão.**
- **Templates removidos.** "Preciso de uma decisão técnica para continuar." e "Decisão técnica enviada nos passos do plano." não diziam qual pergunta nem qual decisão. Um registro antigo, sem o evento da transferência, grava "Pergunta/Resposta técnica registrada." só no histórico interno, para não perder a linha do tempo.
- **Trilha interna.** O `internalContent` da mensagem guarda id, pergunta, motivo, resultado, resposta, evidências e efeito. Ele já passava pela máscara de segredos, sem blocos de código e com limite de 1.500 caracteres. Nada novo vai para log. O raciocínio do modelo nunca entra no relatório estruturado, então não há o que filtrar.
- **Deduplicação.** O id da transferência (hash estável da RM-024) entra na chave da etapa (`claimStep`), na idempotência do comentário no outbox e no prefixo das mensagens. Antes, duas dúvidas da mesma rodada colidiam na chave `<execução>:question:<rodada>` e a segunda sumia do registro.
- **Decisão do dono.** O Supervisor passa a poder mandar `alternatives` (até 4, opção e efeito) com `needs_intervention`. O bloqueio monta uma única mensagem com o problema e as opções. Sem alternativas, a mensagem é a pergunta, como antes. A saída de escopo (RM-025) traz duas opções fixas: revisar o plano ou manter o escopo. O prompt do Supervisor pede de 2 a 4 opções, mas o efeito no modelo real não foi medido.
- **WhatsApp.** O aviso de andamento já não falava da dúvida interna (RM-015). O teste novo roda o workflow real com agentes falsos e confirma: a discussão resolvida não gera mensagem, e a decisão do dono sai uma vez só.

## RM-027

- **Duas travas para abrir o debate.** O campo `consultMode: debate` é a sugestão do James, e o texto da mensagem precisa pedir discussão (debater, discutir, reunir, segunda opinião). Uma pergunta comum com o campo errado recebe a resposta direta do próprio James, que o prompt pede junto. Pedido com outras palavras ("o que a equipe acha?") não abre debate. **Para revisão.**
- **Sem grafo novo.** A sequência é fixa (três posições e uma síntese), sem decisão de rota, então um laço simples no `TechnicalDebateService` basta. O `TaskExecutionWorkflow` não foi tocado: debate não é tarefa e não deve passar pelo diário, pelo cartão ou pela aprovação. **Para revisão.**
- **Sem ferramentas.** Os participantes não leem arquivos nem a web. O contexto é o problema que o dono descreveu (montado pelo James em `question`) e o nome do projeto pessoal. Assim não há alteração possível nem disputa de workspace. Dar leitura do workspace de um projeto pessoal fica para quando a RM-028 mostrar que falta evidência. **Para revisão.**
- **Em sequência, não em paralelo.** É mais lento (quatro chamadas seguidas), mas não disputa cota nem workspace. O tempo total tem teto, e a chamada que passa do tempo deixa de ser esperada. Ela não é cancelada: termina presa ao teto por execução (`AGENT_MAX_BUDGET_USD`).
- **Modelos.** Cada participante usa a regra do seu papel sem escopo de projeto: Supervisor no modelo de apoio, Developer e Reviewer no principal. O custo esperado é maior que o de uma consulta individual, e por isso o modo fica desligado até a RM-028 medir o ganho.
- **Mínimo de duas posições para a síntese.** Com uma só não há o que comparar, e a resposta seria uma opinião individual apresentada como consenso.
- **Telemetria.** Cada chamada já é uma `agent_execution`. O serviço só loga `debate.finished` (chamadas, custo, duração, perspectivas faltantes) e `debate.participant.failed`, sem o problema nem as posições.

## RM-028

- **Critério de pontuação objetivo e fraco de propósito.** A cobertura vem por termos, e a precisão pelos números que não vieram do problema. É barato, reproduzível e não exige um segundo modelo como juiz, que custaria mais e traria o próprio viés. Em troca, a tabela é para o dono revisar, não para decidir sozinha. **Para revisão.**
- **Linha de base individual** é o participante de arquitetura (Supervisor) com o mesmo problema, sem ferramentas. O roadmap pede "consulta individual com o mesmo contexto". O Study Guide não serve, porque tem biblioteca e web, e a comparação mediria as ferramentas, não o debate.
- **Ganho só conta sem perda de precisão.** Debate que cobre mais, mas inventa número, não acrescenta informação útil.
- **Conclusão pendente** e modo desligado, como o roadmap manda quando não há execução real autorizada.

## RM-029

- **Adiar a busca vetorial.** Não há evidência real de falha recorrente. A falha que o mecanismo atual tem (só os 8 fatos mais recentes do escopo) se resolve com a busca textual do Postgres, que mediu 6/7 contra 4/7 sem serviço novo.
- **Também não ativar a busca textual agora.** O roadmap proíbe mudar produção com base neste estudo, e não se sabe se algum escopo real passa de 8 fatos vigentes. O estudo deixa a consulta para o dono conferir e a troca de ordenação descrita, testada e reversível. **Para revisão.**
- **Medição.** É feita na mesma ORM e no mesmo SQL de produção (`MemoryFactTypeormRepository.record`, filtros de `findActive`), num Postgres 16 descartável. O resultado do Postgres é igual ao da versão em memória, e por isso só a versão em memória roda no `npm test`.

## RM-030

- **Adiar sem protótipo.** O roadmap pede protótipo "para a opção mais simples capaz de resolver o caso", mas não existe caso: nenhuma demanda recorrente com lacuna medida. Criar um protótipo sem caso seria o "agente ocioso" que a fase 8 quer evitar.
- **Limiar para reabrir:** 5 pedidos do mesmo tipo por mês, com 30% ou mais terminando em falha, limite de turnos, revisão esgotada ou esclarecimento repetido, medido pelo `costs:report`. **Para revisão.**
- **Comercial.** Não é preciso código novo para respeitar "pesquisa não autoriza contato". O schema da pesquisa já não tem `messages` nem `attachments`, e o envio a terceiros exige pedido explícito do dono e passa pelo autorizador do WhatsApp.


## Papéis de agente após o roadmap (22/12/2026)

O dono avaliou uma tabela de papéis: James, Atlas, CTO, Tech Lead, Developer, QA, Reviewer, DevOps, Documentation e Finalizer. Ficou decidido seguir a ordem do RM-030: primeiro um serviço determinístico, depois um perfil com skill e só por último um agente novo.

- **QA vira perfil do Developer, não agente novo.** Motivo: a NOUS-013 rodou sem ferramentas porque um pedido de validação caía em gestão ou pesquisa.
  - Nova operação `validation` (acesso `test`), reconhecida quando o pedido começa com valide, teste, homologue, reproduza ou rode os testes.
  - Novo track `validation` com o `ValidationDefinition`.
  - O QA lê o workspace e roda comandos. Só grava em `docs/validacao/` (relatório) e em `storage/validation/` (arquivos de teste), e o hook de operação e o journal conferem isso.
  - Vai direto ao Finalizer, sem Reviewer nem Documentation, porque não altera código.
  - Exige cartão confirmado, como o desenvolvimento. A palavra no meio de um plano descrito não conta, para não mudar a operação na revisão do plano.
- **O "CTO" é o Supervisor com conhecimento de decisão** (`knowledge/engineering/architecture-decisions.md`): reaproveitar antes de criar, ordem de comparação entre caminhos e quando perguntar.
  - O teto de contexto do Supervisor (RM-022) sobe de 15 500 para 18 500 caracteres: medido 17 044, folga de ~8%.
  - O teto do novo perfil `validation` fica em 19 500 (medido 17 495).
- **Tech Lead descartado.** A coordenação já é feita pelo Supervisor, pelo handoff (RM-024/025) e pelo ciclo entre Reviewer e Developer.
- **DevOps adiado.** A operação `infrastructure` já existe com aprovação específica. Um perfil próprio só entra com a primeira demanda real.
- **Para revisão.** Pedido misto ("implemente e valide") continua como desenvolvimento, e a tarefa `testing` dentro dele roda com o Developer comum.

## Fila por projeto e roadmap em documento (22/12/2026)

Motivo: NOUS-022 terminou só com o levantamento ("quer que eu siga?"), mas contou como concluída. A NOUS-023 rodou em cima de trabalho pela metade, e um "sim" solto ficou ambíguo entre várias demandas.

- **Parar sem entregar não é concluir.** O Developer e os perfis de pesquisa e validação preenchem `ownerDecision` quando param antes do escopo. Isso vira pergunta bloqueante e a tarefa fica bloqueada, sem liberar dependentes.
- **Fila por projeto** (decisão do dono):
  - só uma tarefa por projeto anda por vez;
  - a que tem execução e não terminou, inclusive parada, segura a fila;
  - a próxima é a primeira aprovada e pronta, por ordem de aprovação e depois de código;
  - concluir ou cancelar libera a fila, e aprovar com a fila ocupada diz quem está na frente.
  - **Para revisão:** tarefa parada segura o projeto até o dono responder, retomar ou cancelar. As tarefas antigas paradas (ex.: NOUS-002, 003, 005, 009 e 006) precisam ser canceladas para a fila andar.
- **Roadmap em documento, aprovação por fase** (decisão do dono):
  - o `.md` é o plano, montado sem modelo (custo zero de planejamento);
  - cada fase é uma demanda com até 12 itens em sequência;
  - o item é marcado no documento quando a tarefa termina, e a próxima fase é proposta automaticamente ao fim da anterior;
  - ação sensível continua pedindo aprovação específica.
  - **Para revisão:** a operação da fase é sempre desenvolvimento ("Implemente a fase…"). Um item de validação dentro do roadmap roda com o Developer comum.
- **Gerar roadmap** (pedido do dono, 22/12/2026): "Atlas, monte um roadmap de X" usa o modelo de planejamento do Atlas, na conta certa e com as mesmas ferramentas de leitura do planejamento, para escrever as fases.
  - O sistema grava um `.md` **novo** em `docs/roadmaps/` (nunca sobrescreve) e não cria tarefa nem execução.
  - O dono revisa e manda "siga". Gerar e executar ficam separados de propósito, para um roadmap gerado nunca rodar sem o dono ler.
  - Teto de contexto novo: `atlasRoadmap` 34_000, igual ao do planejamento, porque o prompt tem o mesmo tamanho.

## Transcrição local de áudio do WhatsApp (NOUS-031, 22/12/2026)

- **Ferramenta: whisper.cpp (`whisper-cli`) com ffmpeg.** Roda na máquina, então o áudio não sai dela, como o pedido exige. O ffmpeg converte ogg/opus, mp3 e m4a para o WAV que o whisper espera. O modelo padrão é o `ggml-small.bin`, em português.
- **Falha vira aviso fixo ao remetente.** O James não é chamado. O motivo vai só para o log (`audio.transcription.failed`), que nunca leva o áudio nem o texto.
- **Download com tempo limite e recusa por tamanho antes de baixar.** Sem o tempo limite, um download travado prendia as mensagens seguintes, inclusive as de texto.
- **Para revisão:** o limite de tamanho fica em duas variáveis, `WHATSAPP_AUDIO_MAX_BYTES` e `AUDIO_TRANSCRIPTION_MAX_BYTES`, porque o módulo `whatsapp` não lê a configuração do módulo `transcription`. As duas têm o mesmo padrão (16 MiB) e precisam ser mantidas iguais à mão.

## Restart confirmado e instância de teste (NOUS-032, 23/12/2026)

- **Sucesso só com confirmação.** O `scripts/restart.sh` só imprime `OK` (código 0) quando há um único pid novo no pm2, ele é o único escutando na porta, responde HTTP e continua vivo depois de 12s. Senão imprime `FALHA: <motivo>` (código 1). Argumento inválido sai com 2. Antes, o script dizia "restart agendado" e saía com 0 sem conferir nada.
- **Contrato com o app mantido.** Chamado pelo app (`pm_id` no ambiente) ou com `--detach`, o script continua respondendo `Build ok; restart agendado.` e grava o `OK`/`FALHA` em `storage/logs/restart.log`. O adapter do módulo `system` não mudou.
- **Nunca mata quem ocupa a porta.** Se outro processo estiver na porta, o script avisa e para. Uma trava `flock` por instância recusa duas execuções ao mesmo tempo.
- **Instância de teste isolada** (`scripts/restart-test-instance.sh`): cópia do código fora do repositório, porta 3100, daemon pm2 próprio, Postgres e Redis próprios e WhatsApp, Trello, Slack e workers desligados. O script recusa o pm2 padrão, o nome `thiago-agent` e a porta da principal. Resultados em `docs/validacao/nous-032-restart.md`.
- **Para revisão:** nos testes, a principal estava rodando fora do pm2 (`nest start`), e nesse estado o restart pelo WhatsApp é recusado de propósito. Para voltar ao pm2, siga a "Migração inicial" do README.

## Acesso root para os agentes do NOUS (23/12/2026)

Decisão do dono: "somente instruções vindo do NOUS podem fazer tudo".
- `AGENT_ROOT_ACCESS=true` (só junto com `AGENT_FULL_ACCESS`) tira o hook de comando destrutivo dos agentes com acesso total.
- O hook de arquivo de segredo fica, porque credencial não pode entrar em prompt nem em log.
- O Reviewer (só leitura), o Finalizer, o Atlas e os especialistas confinados não ganham nada.
- **Risco aceito pelo dono:** o agente lê conteúdo de fora (cartões, sites, repositórios). Uma instrução maliciosa nesse conteúdo pode virar comando como root. Para desfazer, basta `AGENT_ROOT_ACCESS=false` no `.env` e reiniciar.

## Responder a uma tarefa parada e falhas classificadas certo (23/12/2026)

O que aconteceu na conversa da madrugada (CTX-003 e NOUS-035):
- A CTX-003 parou com uma pergunta ao dono. Não havia caminho para responder: o "decida por mim" virou pedido novo (as demandas CTX-005 e CTX-006), e o "retome a 003" era recusado, porque a retomada só aceita execução que falhou.
- A NOUS-035 estourou o limite de 15 passos do Supervisor. O `WorkflowJournal` tratava qualquer erro com status 500 como integração indisponível, inclusive o `DomainException` do próprio agente. Por isso houve seis tentativas iguais, com cerca de US$ 3,80 gastos.
- "Sim, cancela as três" saiu sem os códigos, porque o James só tinha `demandCode` (um código).

Correções:
- **Intenção `answer` no James.** O roteador manda `responde <código>: <resposta>`. O `ProjectExecutionService.answer` cria uma execução nova da mesma tarefa, com a pergunta e a resposta no pedido, e a tarefa volta para desenvolvimento segurando a fila. Nunca abre demanda nova. A retomada de uma tarefa que espera resposta agora mostra a pergunta e pede a resposta.
- **Cancelar várias:** `demandCodes` em `cancel` vira `cancela A B C`.
- **Falhas:** o `DomainException` não é mais falha transitória. O `error_max_turns` vira `turn_limit`, sem retentativa automática, com a mensagem "o agente usou todos os passos permitidos sem terminar".
- **Supervisor com `maxTurns` 25:** com 15 ele não terminava o plano de uma demanda que exige ler muito código.

## James irrestrito e plano pessoal sem RAG (24/12/2026)

- **James irrestrito na rodada do dono.** O dono pediu, ciente dos riscos, que o James pudesse fazer qualquer coisa na máquina, e que isso fosse regra fixa (`.claude/rules/09-james-acesso-irrestrito.md`). Na conversa individual com o dono, o James recebe todas as ferramentas e roda sem os hooks de comando destrutivo, de segredo e de operação. A decisão vale só para o dono: outro contato continua com o James só de leitura, porque a decisão foi sobre o que o dono pede.
- **Plano pessoal sem RAG.** O plano tem uns 31 mil tokens em 61 blocos já etiquetados, o que cabe com folga no contexto. O agente lê um sumário (cerca de 4 mil tokens) e abre os blocos que quiser, e essa escolha feita pelo modelo vale mais que busca vetorial nesse volume. O arquivo fica em `storage/profile/` (fora do Git) e é lido sem cache. RAG volta à mesa se o perfil passar de uns 100 mil tokens (ver `docs/relatorios/NOUS-014-rag.md`).

## Worktree por tarefa (26/12/2026)

- **Problema:** o Developer trabalhava direto no diretório do projeto. No NOUS, esse diretório é o que está rodando, e a NOUS-036 deixou alterações pela metade lá, o que travou o deploy de outro PR.
- **Decisão:** cada tarefa de projeto roda num worktree git próprio, na branch `nous/<código>`, criada a partir do ramo padrão do origin. Ao concluir com revisão aprovada, o resultado vira um commit nessa branch, e o push e o merge ficam fora desta etapa. Se não houver git ou o worktree falhar, a tarefa segue no diretório do projeto, para o worktree proteger sem impedir a execução.

## Atlas investiga antes de planejar (26/12/2026)

- **Problema:** o Atlas planejava sem ferramentas (`allowedTools: NONE`, 2 passos), só com nome e descrição do projeto. O plano saía às cegas, e daí vinham as perguntas ao dono e as lacunas que o Supervisor transformava em `blockingQuestions`.
- **Decisão:** no planejamento e no roadmap o Atlas lê o projeto (Read/Glob/Grep, só no diretório do projeto, até 20 passos), começando pelas regras do projeto alvo. Pergunta só quando há efeito irreversível ou externo não autorizado, decisão de produto sem pista ou credencial; o resto ele decide e registra em `assumptions`. O Supervisor segue a mesma política. A consulta de status continua barata, sem ferramentas e com 2 passos.
- **Fica como está:** o cartão do Trello continua obrigatório para executar. A exigência está no `applyPolicy`, que é a garantia de escopo das tarefas de projeto, e o problema relatado eram as perguntas, não o cartão.

## Deploy do próprio NOUS pelo WhatsApp (26/12/2026)

- **Fluxo:** a tarefa do NOUS termina num commit na branch `nous/<código>`, e o James sugere "sobe <código>". Com o pedido do dono, o `scripts/self-deploy.sh` testa e compila no worktree, mergeia o PR, atualiza a pasta principal e reinicia.
- **Segurança da operação:** nada muda se a pasta principal tiver alteração sem commit ou não estiver na main. Build ou teste quebrado na branch para antes do merge. Restart que falha volta sozinho para a versão anterior: revert do merge na main e restart. O resultado chega no aviso de on-line, porque o processo que recebeu o pedido morre no restart.
- **Só tarefa concluída e só do próprio NOUS:** o Atlas recusa tarefa não concluída, e o script só acha worktree de branch do repositório que está rodando.

## Documento recebido e plano de estudos (28/12/2026)

- **O documento chega inteiro a quem executa.** O código anexa o texto ao plano pendente e à tarefa, sem passar pelo resumo do James. Fica no próprio campo de texto (`request-envelope.ts`), sem migration.
- **O destino não depende do modelo.** Citar "Learning Path" basta, e a trilha `learning_roadmap` é fixada mesmo que o Supervisor escolha outra. O conteúdo do documento não muda rota nem categoria.
- **Longo demais é recusado, não cortado.** Um corte em silêncio faria o agente registrar meio plano.
- **Risco aceito:** na rodada do dono o James é irrestrito (regra 09) e lê o documento. O prompt manda tratar o conteúdo como dado, mas não há trava técnica contra instrução maliciosa dentro de um arquivo de terceiros.

## Hermes para toda a equipe e mensagens curtas (28/12/2026)

- **Problema:** o "sim" depois de um relato do Hermes virava pedido solto ao Atlas; os outros agentes não tinham como pedir git, pasta ou biblioteca; uma reentrega depois de queda podia repetir comandos; e os planos chegavam ao WhatsApp com 8 a 11 mil caracteres.
- **Quem decide é o código, não o modelo.** O agente pede por uma ferramenta única e uma lista fechada separa rotina, pedido que espera o dono e recusa. Comando desconhecido nunca vira rotina. Foi preferida a uma lista de proibidos porque esta sempre esquece algum caso.
- **Autorização presa aos comandos exatos.** A pergunta é montada do registro, não do texto do agente, e um "sim" vale uma execução. "Decide você" conta como não.
- **A etapa de documentação não para a tarefa.** O fluxo dela vai direto ao Finalizer; o pedido fica registrado no resumo.
- **Avisos a cada passagem de mão, fora do histórico.** O dono pediu para acompanhar cada passo, o que muda o silêncio definido no RM-026: a conversa interna agora aparece numa linha, sem o conteúdo da dúvida. Fora do histórico para não gastar o contexto do James nem tirar da vez a pergunta que espera resposta.
- **Teto de contexto (RM-022):** James 26.500, pesquisa 13.500 e Finalizer 12.500 caracteres. O motivo é `global/hermes` (cerca de 900 caracteres), que todo agente passou a carregar, e as regras da mensagem curta do Finalizer.
- **Limites:** a trava de um Hermes por vez é do processo (o app roda em instância única). O `git commit` do Hermes executa os hooks de git do repositório. No Codex o operador é recusado, porque lá não há o hook de comando exato.
- **Sem caso de Hermes na avaliação paga do James.** A intenção `machine` só existe na rodada do dono, em que o James tem acesso total: a avaliação poderia executar o pedido na máquina. A rota é coberta por testes sem modelo.

## Hermes sem confirmação do dono (30/12/2026)

- **Decisão do dono:** o Hermes pode sempre fazer qualquer coisa que a equipe pedir. Substitui a autorização por comando de 28/12/2026.
- **Motivo:** a lista fechada parava a tarefa até em leitura (`git branch --show-current`, na NXO-042).
- **O que saiu:** a pergunta "só roda isto com o seu sim", a parada da tarefa e a espera pela resposta, em qualquer projeto.
- **O que ficou:** registro em `machine_operations`, aviso no WhatsApp, hook de lista exata, hook de arquivo de segredo, recusa de credencial no comando e de reiniciar o próprio sistema no meio da tarefa. Tarefa só de leitura continua sem a ferramenta.
- **Risco aceito:** push, merge, deploy e exclusão deixam de ter trava técnica. O limite passa a ser o plano aprovado e o texto dos agentes.

# NOUS · Arquitetura operacional

## O que muda no fluxo

O caso de referência é uma auditoria de orbita-api, orbita-docs e orbita-front. Os três nomes pertencem ao mesmo projeto. O plano identifica o escopo antes da fila técnica. O aceite do proprietário libera a preparação do cartão e o worker verifica o vínculo antes de entregar a etapa ao agente.

A implementação reaproveita Atlas, as transações TypeORM, a caixa de saída transacional, o adaptador do Trello e o grafo LangGraph. O backend decide projeto, permissões, conta e transições. As instruções em knowledge/global orientam o comportamento e a comunicação.

## Projeto e permissões

[ProjectResolver](../src/modules/project-management/application/services/project-resolver.service.ts) reúne PostgreSQL e catálogo local. Reconhece o nome, slug, prefixo, UUID, aliases, URL, diretório, repositórios e vínculo MCP. O contexto inclui o plano pendente e até quatro mensagens recentes do solicitante. Respostas como “continue” dispensam consulta remota. O diretório do worker só é usado como último recurso na entrada da fila.

O cadastro do banco prevalece por slug. O catálogo local pode registrar um projeto ativo ausente sob demanda. Uma pausa no banco é preservada. Um resultado exclusivo do MCP precisa de vínculo local para receber permissões. Use aliases e repositories no [catálogo](../projects.example.json). Para atualizar cadastros existentes, revise e importe o catálogo local pelo fluxo de [gestão de projetos](gestao-projetos.md). O diretório de um projeto com vários clones deve conter as pastas cadastradas.

| Categoria                 | Cartão      | Limite da etapa                                                                     |
| ------------------------- | ----------- | ----------------------------------------------------------------------------------- |
| Conversação               | Dispensado  | Resposta pessoal                                                                    |
| Consulta                  | Dispensado  | Leitura e relatórios locais ou MCP conforme permissão                               |
| Pesquisa simples          | Dispensado  | Fontes públicas                                                                     |
| Gestão de projetos        | Obrigatório | Gestão do cartão e planejamento. Registro simples de cartão pode ocorrer sem modelo |
| Auditoria de repositórios | Obrigatório | Leitura e Git restrito aos clones indicados                                         |
| Desenvolvimento           | Obrigatório | Edição no workspace e scripts declarados                                            |
| Revisão técnica           | Obrigatório | Leitura                                                                             |
| Documentação              | Obrigatório | Escrita de Markdown                                                                 |
| Infraestrutura            | Obrigatório | Mudanças locais dentro do escopo                                                    |
| Prospecção                | Obrigatório | Pesquisa pública, sem envio automático                                              |
| Validação (QA)            | Obrigatório | Leitura e comandos; grava só em `docs/validacao/` e `storage/validation/`           |

A classificação de linguagem natural usa padrões em português. Um pedido ambíguo pode precisar de esclarecimento. A [política](../src/shared/agent-kit/application/services/policy-engine.ts) verifica o agente e o vínculo da execução antes de liberar ferramentas. A [seleção de conta](../src/shared/agent-kit/application/services/account-router.ts) exige projeto profissional, conta work, slug exato em AGENT_WORK_PROJECTS e etapa técnica aprovada. O padrão inclui orbita, nimbus e acme. A lista vazia desabilita o uso profissional. Os modelos usam AGENT_ECONOMY_MODEL, AGENT_STANDARD_MODEL opcional e ANTHROPIC_MODEL.

O Atlas planeja projetos profissionais na conta de trabalho (`routeContextProjectAccount`: só o Atlas e o James, só projeto com slug em AGENT_WORK_PROJECTS; planejar e conversar não executam nada). Na conversa com o dono, o escopo é decidido antes do prompt, sem modelo (`conversation-scope.builder.ts`): o projeto protegido (profissional ou confidencial) citado pelo nome, slug, prefixo ou repositório, ou, sem citação nenhuma, o do plano pendente e, sem plano, o da última resposta (a resposta de falha da conta de trabalho não marca projeto, para a conversa não ficar presa nela). Numa rodada de projeto protegido o James recebe só as mensagens daquele projeto (marcadas em `conversation_messages.context_project`; as antigas, sem marca, pelo nome citado), o plano pendente se for dele e só ele na lista de projetos; projeto profissional roda na conta de trabalho e, se ela falhar, a rodada para com aviso (`conversation.work_account.unavailable`), sem cair na conta pessoal. Numa rodada pessoal nada protegido entra no prompt. Dois projetos protegidos na mesma mensagem: o James nem é chamado e o dono recebe o pedido de um assunto por vez. Especialistas (conta pessoal) não respondem dentro de rodada profissional. Matriz completa em [decisões do roadmap](nous/decisoes.md#rm-004). Cada plano exibido vira uma revisão em `plan_revisions` (append-only: solicitante, demanda, revisão, motivo, operação, repositórios, critérios, texto e, depois, a aprovação com o id da mensagem). Sem plano pendente, o James recebe a última revisão visível no escopo para resumir; aprovação enviada no WhatsApp antes de a revisão atual ser exibida é recusada; com dois ou mais planos esperando aprovação, "pode seguir" sem código pergunta qual ([RM-006](nous/decisoes.md#rm-006)). Mensagem sobre uma demanda (código citado, plano pendente ou última revisão aberta) é separada em pergunta (só leitura), nota (anexada, sem credencial), ajuste, retirada ("não altere o front") e pedido novo explícito (`demand-message.classifier.ts`): o ajuste antes da aprovação revisa a mesma demanda, com o mesmo código e cartão; durante a execução, a revisão aprovada continua, o ajuste fica anotado e o repositório retirado é negado pelo `operation-access.hook.ts` já no próximo efeito (`ExecutionRestrictionRegistry` + `withdrawnRepositories` na política) ([RM-007](nous/decisoes.md#rm-007)). Se a conta de trabalho não responder no planejamento de projeto profissional, não há plano local: nada é criado, o pedido fica pendente e o dono recebe a causa resumida (limite de uso, falta de configuração ou autenticação, tempo esgotado), com o aviso `project.planning.unavailable`; "planeje de novo" retoma o mesmo pedido ([RM-008](nous/decisoes.md#rm-008)). O plano do modelo passa pela validação do backend (`plan-contract.validator.ts`): repositório fora do projeto ou da análise pedida, tarefa de escrita em operação de leitura, tarefa fora da documentação, critério de aceite não verificável e checklist vazio recusam o plano; o modelo tem uma correção e, se continuar inválido, nada é criado e o dono recebe as causas (`project.plan.rejected`, só a contagem). O WhatsApp mostra a revisão, os repositórios efetivos, o que fica fora, o que falta confirmar, a complexidade com motivo e o custo (desconhecido quando o modelo não estima, com o teto `PROJECT_TASK_BUDGET_USD`); o cartão da tarefa principal mostra a mesma revisão com escopo, riscos e hipóteses ([RM-009](nous/decisoes.md#rm-009)). Para o dono, cada rodada do James recebe o "Estado confirmado das demandas" (`AtlasService.demandStatus`), montado do banco e da outbox, filtrado pelo escopo da rodada e independente do corte de 20 mensagens do histórico: código, estado, revisão aprovada ou não, último evento, bloqueio, próxima ação e situação do cartão. "Cartão criado" exige o id externo gravado; entrega pendente, falha, projeto sem quadro e ausência de registro aparecem como tal ([RM-010](nous/decisoes.md#rm-010)). O James devolve a intenção do anexo B do roadmap (`conversation-intent.enum.ts`) e não a ação. O `resolveConversationDecision` trata os campos como sugestão:

- projeto fora da lista do backend vira pergunta;
- código fora do formato é descartado;
- aprovação sem plano, ajuste, cancelamento ou retomada sem alvo viram pergunta sem efeito;
- nota só vale em ajuste ou aprovação.

Saída fora do contrato também vira pergunta, sem gravar plano nem task (`conversation.decision.invalid`) ([RM-011](nous/decisoes.md#rm-011)).

O caminho com efeito de cada mensagem sai de um único roteador, `conversation.router.ts`.

- Antes do James só entram comandos completos, conferidos no texto inteiro: `aprovo CÓDIGO`, `retoma CÓDIGO`, `cancela CÓDIGO`, "Atlas …" e a frase fixa de aprovação de um plano antigo de projeto. Citação, encaminhamento e documento colado não disparam comando.
- Depois do James, `routeConversation` escolhe uma rota: aprovação pela política do Atlas, Atlas com a intenção e o projeto escolhidos, comando canônico (`retoma`/`cancela`) para retomada ou cancelamento com alvo, proposta de desenvolvimento ao Atlas, bloqueio com explicação (aprovação que cita outro código, aprovação de quem não é o dono) ou aplicação da decisão do James.

([RM-012](nous/decisoes.md#rm-012))

Aprovação sem código (“sim”, “pode seguir”) só vale enquanto o pedido de aprovação for a última coisa em aberto na conversa: a última mensagem do James é o plano, um pedido de aprovação ou uma resposta sem outra pergunta. Se o James perguntou outra coisa, o aceite vira uma confirmação curta e nada é aprovado. Ações protegidas continuam exigindo `aprovo CÓDIGO`. A revisão do plano guarda se foi aprovada por código ou implicitamente, e a informação dita junto do aceite vira nota da demanda, a menos que traga credencial ([RM-013](nous/decisoes.md#rm-013)).

`cancela CÓDIGO` age conforme o estado da demanda:

- **Esperando aprovação, na fila ou parada:** cancela na hora. O worker recusa a execução ao começar.
- **Em execução:** pede uma parada cooperativa. A etapa atual termina e nenhuma nova começa. A tarefa fica cancelada e o dono recebe o que já estava feito.

Nada é desfeito automaticamente, e excluir o que já foi alterado é outra decisão.

`retoma CÓDIGO` só vale para tarefa bloqueada sem cancelamento pedido. Concluída e cancelada não reabrem. Retomar nunca reinicia o app: o reinício é a ação `restart`, pedida explicitamente ([RM-014](nous/decisoes.md#rm-014)).

Dúvidas técnicas do Developer ficam entre ele e o Supervisor, sem aviso ao dono, até `MAX_HANDOFF_HOPS_PER_STAGE` (2 por rodada do Developer, [RM-025](nous/decisoes.md#rm-025)). A dúvida seguinte vira uma única mensagem "Parei no meio da execução porque preciso de uma decisão sua" e bloqueia a tarefa com a pergunta. Respostas e relatórios mostram o estado em português (`describeTaskStatus`), nunca o valor do enum ([RM-015](nous/decisoes.md#rm-015)). Projeto pessoal marcado como confidencial e a entrega confidencial continuam locais. O plano escolhe a complexidade (low, medium, high) e ela vale na política no lugar do padrão da operação: abaixo de high, Supervisor e Reviewer usam `AGENT_SUPPORT_MODEL`. A categoria sai do texto do pedido (`TaskManager.classify`): verbo de mudança (implemente, corrija, ajuste, planeje...) é desenvolvimento, verbo de análise (verifique, confira, analise...) é auditoria só de leitura, e mudança vence análise. A intenção `plan` do James não conta como pedido de escrita, porque cobre também "verificar". Sem verbo que diga o que fazer ("o login da Orbita"), o Atlas pergunta se é para analisar ou mudar e não cria demanda; a resposta completa o mesmo pedido. O padrão de quem não tem categoria é auditoria (menor privilégio), menos na importação explícita de um cartão do Backlog, que é pedido de trabalho. O plano mostrado ao dono diz se é só leitura ou se altera código. Plano antigo na fila sem operação gravada e sem verbo reconhecível é bloqueado para reavaliação, em vez de virar desenvolvimento. Na execução, `TaskManager.policy` recusa categoria desconhecida e repositório fora do projeto, e o hook `operation-access.hook.ts` nega Write, Edit e Bash em operação de leitura (e qualquer escrita fora de `.md` na documentação; na validação, qualquer escrita fora de `docs/validacao/` e `storage/validation/`), com o aviso `agent.tool.denied` só com a ferramenta e a operação. No Codex a lista de ferramentas já vem da política, sem esse hook. Operações gerenciais privadas sem tratamento local e prospecção confidencial ficam bloqueadas. Uma conta de trabalho sem diretório configurado falha. O caminho opcional de contingência por cota exige um perfil Codex profissional separado. Consulte o [mapa de acesso aos 33 contratos MCP](tbfernandes-tools.md).

## Aprovação e recuperação

O [Task Manager](../src/modules/project-management/application/services/task-manager.service.ts) identifica pedidos iguais no mesmo projeto e cartão de origem. O Atlas repete a verificação sob bloqueio de linha antes de reservar códigos. A deduplicação compara texto normalizado e demandas abertas. Paráfrases podem gerar propostas diferentes.

O aceite vincula o proprietário por identificador resumido, horário, projeto, conta, diretório, repositórios, agentes, dependências, critérios, conteúdo e referências já existentes. Alterações materiais invalidam o vínculo. Operações sensíveis exigem o código explícito do plano. A autorização não concede ferramentas adicionais. Uma proposta legada aceita imediatamente pode ser reaproveitada preservando o texto. Uma execução legada já enfileirada exige histórico de aprovação e passa por restrições adicionais.

O Trello recebe os cartões após aprovação. Um cartão ausente, arquivado ou no quadro errado impede a execução. O worker volta a verificar uma movimentação recém-solicitada após dois segundos. Falhas persistentes usam espera crescente. A caixa de saída mantém entregas obrigatórias pendentes com intervalo máximo de 15 minutos. A sincronização relê o estado atual e usa marcadores, versões e chaves de idempotência.

A [migração 2026122000004](../src/modules/project-management/infrastructure/persistence/migrations/2026122000004-OperationalPolicy.ts) acrescenta project_tasks.operation e workflow_steps. O [diário](../src/modules/orchestration/application/workflows/workflow-journal.ts) salva resultados por execução, etapa e rodada. Na reentrega pelo BullMQ, o grafo recompõe as etapas concluídas. Uma escrita iniciada sem confirmação exige reconciliação humana. A retomada depende da reentrega do job. O diário contém resultados internos e precisa das mesmas proteções de acesso e retenção do banco.

### Demanda existente e cancelamento

- Mensagem que cita o código de uma demanda aberta é sobre ela: plano esperando aprovação é revisado com o complemento; demanda bloqueada ou em andamento recebe orientação (`retoma`/`cancela`) em vez de virar tarefa nova. Demanda concluída não volta: o pedido abre outra.
- O "sim" (ou "pode seguir") aprova o plano pendente a qualquer momento, desde que seja a mesma versão; operações sensíveis continuam exigindo `aprovo CÓDIGO`.
- `cancela ORB-011 e ORB-012` (só o dono) cancela demandas paradas (backlog, aguardando aprovação, a fazer sem execução, bloqueada). Em desenvolvimento, revisão ou documentação é recusado até terminar ou bloquear.

### Falhas e retomada

A [migração 2026122100000](../src/modules/project-management/infrastructure/persistence/migrations/2026122100000-TaskFailures.ts) cria `task_failures`, o histórico de falhas por execução: etapa (`node_key`), tipo, ação tomada, mensagem mascarada e quando foi resolvida.

- **Etapa que falha com o processo vivo** sai do diário (a reserva é apagada) e roda de novo na próxima tentativa; as concluídas voltam do diário. Saída que parece credencial é mascarada antes de ir para o diário, em vez de descartar a etapa.
- **Retentativa automática** ([classificador](../src/modules/orchestration/application/services/task-failure.classifier.ts)): saída fora do formato, integração fora do ar e erro do agente repetem sozinhos até 2 vezes (1 min e 5 min), só em execução com cartão confirmado (com diário). A task continua RUNNING e o dono recebe um aviso.
- **Fica com o dono**: escopo/configuração, etapa interrompida por queda do app (pode ter deixado efeito) e revisão esgotada. O cartão vai para Bloqueado e a mensagem diz como retomar.
- **Retomada** (`retoma NOUS-003`, `tenta de novo a NOUS-003`, só o dono): a **mesma** execução volta para a fila (`RequeueTaskUseCase`, FAILED ou concluída com revisão reprovada → QUEUED), o cartão volta para Desenvolvimento e o workflow continua pelo diário. Reservas sem resultado são liberadas. Se a revisão tinha esgotado, a conclusão sai do diário e o loop ganha mais `MAX_REVIEW_ROUNDS` rodadas. Tarefa esperando resposta às perguntas do plano não é retomada: segue pelo fluxo de perguntas.
- Uso do modelo esgotado continua sendo pausa (não falha), como antes.

## Memória do assistente

- **Preferências explícitas** ([RM-017](nous/decisoes.md#rm-017)): só o dono, só o que ele declarou ("prefiro respostas curtas"). O James marca a intenção `preference` com uma chave da lista fechada (`PreferenceKeyEnum`: tamanho, formato, tom, idioma, como chamar) e o backend (`UserDirectiveService`) valida: recusa segredo, credencial e qualquer menção a aprovação, permissão, regra ou ação de risco. Pedido só desta vez não é gravado. Fica em `user_directives` com conta (pessoal ou trabalho), escopo (global ou projeto), origem (`whatsapp:<id da mensagem>`) e vigência; corrigir fecha a anterior (`superseded_at`) e um índice único parcial garante uma vigente por chave e escopo. No prompt entram até `CONVERSATION_MEMORY_CONTEXT_CHARS` (2000) caracteres, a do projeto antes da geral; o que fica de fora é contado no log, sem valor. A rodada pessoal só lê preferências pessoais; a de trabalho lê as de trabalho e as gerais pessoais. A mensagem atual vale mais que a preferência, e nenhuma preferência muda permissão. `CONVERSATION_MEMORY_ENABLED=false` desliga leitura e gravação sem afetar status e aprovação. Falha da memória não derruba a resposta.

- **Decisões e resumos por projeto** ([RM-018](nous/decisoes.md#rm-018)): quando o dono afirma uma decisão ou fato duradouro ("na Orbita vamos de Postgres"), o James preenche `memoryFact` e o `ProjectMemoryService` grava em `memory_facts` (conta, escopo, assunto, enunciado, tipo decisão/fato/hipótese, origem, validade, substituição). A decisão nova do mesmo assunto substitui a anterior; hipótese nunca substitui decisão e não entra no prompt. Depois da resposta, fora do caminho dela, o `ConversationSummaryService` resume as mensagens que saíram da janela de 20 quando juntam pelo menos 10 (até 60 por lote, uma chamada ao `conversation-summarizer` por conta/projeto do lote, na conta do trecho). O resumo vai para `conversation_summaries` com intervalo, conta, escopo e marca de processamento; o índice único por conversa, escopo e última mensagem impede resumo e fatos duplicados no reprocessamento, e fato não confirmado pelo dono vira hipótese. No prompt, a ordem é: estado confirmado das demandas, depois decisões vigentes, depois o resumo mais recente do escopo (rotulado como "não serve para status"), no orçamento de `CONVERSATION_MEMORY_CONTEXT_CHARS`. Se o estado não puder ser lido, o James recebe "Indisponível agora" e a memória fica de fora. Falha da memória ou do resumo não derruba a resposta. O Documentation registra decisão técnica só onde o repositório já registra decisões; senão devolve `decisionProposals`, que viram pergunta na mensagem final. Responder pergunta não passa pelo Documentation.

- **Consultar, corrigir e esquecer** ([RM-019](nous/decisoes.md#rm-019)): a intenção `memory` do James (`list`, `explain`, `forget`, `correct`) vai para o `MemoryControlService`, que responde só com a memória que a rodada pode ver (mesmas regras de conta e escopo), cada item com código curto (`#a1b2c3`), origem legível ("você disse em 22/12", "tirado de um resumo"), escopo e data. Corrigir grava a versão nova e mantém a antiga como substituída. Esquecer é em dois passos, como `aprovo CÓDIGO`: o James só propõe, e quem apaga é o comando exato `esquece #código`, tratado antes de qualquer interpretação. Código de outra conta, de outro projeto ou inexistente recebe a mesma resposta ("Não achei esse item na memória desta conversa."). Quem não é o dono recebe "Não guardo memória de conversa para este contato.". Ao esquecer ou corrigir: todas as versões do item saem da memória; os resumos que vieram dele ou cobrem a mensagem de origem perdem o texto (a linha fica como marca, para o intervalo não ser resumido de novo); a mensagem de origem sai do contexto dos agentes (histórico do James e resumos); e uma lápide com a impressão digital do fato, sem o conteúdo, em `memory_tombstones`, impede o resumo de reimportá-lo. As conversas sobre a memória (pedido e resposta) também ficam fora do contexto dos agentes. Com `CONVERSATION_MEMORY_ENABLED=false`, nada entra no prompt nem é gravado, mas o dono ainda consulta e apaga; corrigir avisa que a memória está desligada.
- **Apagar memória ≠ apagar histórico, arquivos ou tarefas.** Esquecer tira o item da memória do assistente e dos resumos, e a mensagem de origem do contexto dos agentes. As mensagens continuam em `conversation_messages` (histórico operacional da conversa), e tarefas, planos, aprovações, atividades, cartões, arquivos e telemetria não mudam. Para apagar histórico de conversa ou dados operacionais é preciso outro procedimento, fora do WhatsApp.

## Verificação e resposta à revisão

[RM-023](nous/decisoes.md#rm-023):

- **Relatório do Developer.** O Developer de código devolve `verification`:
  - cada critério de aceite como `met`, `not_met` ou `not_verified`, com a evidência;
  - os comandos que rodou, como `passed`, `failed` ou `not_run`, com o código de saída;
  - as lacunas.
- **Situação calculada pelo backend.** O `assessDeveloperVerification` calcula a situação: validada, com falha ou incompleta. Código de saída diferente de zero vence o "passed" declarado. Relatório sem `verification` conta como incompleto.
- **Aviso na mensagem final.** Se a entrega não estiver validada, o workflow acrescenta "⚠️ Entrega não totalmente validada: …" ou "⚠️ Verificação com falha: …". O aviso vale também no caminho confidencial sem modelo. O Finalizer é instruído a não dizer que está tudo testado.
- **Resposta à revisão.** O Developer responde a cada ponto em `reviewResponses`, como `fixed` ou `disputed`, com evidência e alternativa. O Reviewer recebe isso e a verificação declarada.
- **Divergência que persiste.** Se o Developer contestou e o Reviewer mantém um ponto no mesmo arquivo, a execução para. O responsável recebe uma pergunta com as duas posições, pelo mesmo caminho das dúvidas técnicas bloqueantes. As rodadas continuam limitadas por `MAX_REVIEW_ROUNDS` e pelo teto de custo.

## Transferência técnica entre agentes

[RM-024](nous/decisoes.md#rm-024). `technical-handoff.ts`:

- **Rotas.** A lista é fechada:
  - Developer → Supervisor, para dúvida técnica;
  - Reviewer → Developer, para esclarecimento junto da reprovação.

  O modelo sugere destino, motivo, pergunta e evidências. O id (hash de tarefa, etapa, remetente, destino e pergunta), o remetente, a etapa, a versão do plano, a execução e os saltos restantes vêm do grafo.
- **Recusa.** O grafo recusa em três casos:
  - rota fora da lista;
  - versão do plano antiga;
  - evidência fora do escopo: caminho absoluto, `..`, `~` ou fora de `affectedPaths`, `readings` e arquivos alterados.

  Recusa do Developer vira bloqueio para o dono. Recusa do Reviewer é descartada, e o veredito segue normal.
- **Resposta tipada.** O Supervisor responde com `decision`, `insufficient_evidence` ou `needs_intervention`. Com `needs_intervention`, a execução para com a pergunta dele ao dono. O Developer responde ao Reviewer do mesmo jeito.
- **Registro.** Pedido, resposta e efeito ficam em `technicalHandoffs` no estado, gravado no diário a cada etapa. O id é único: a mesma transferência grava uma vez só.
- **Campo legado.** `technicalQuestion` sozinho vira transferência ao Supervisor. Com `handoff` junto, vale só o `handoff`. A pergunta aceita volta para `technicalQuestion`, que os avisos e o registro da demanda ainda leem.
- **Limites e retomada** ([RM-025](nous/decisoes.md#rm-025)):
  - São 2 encaminhamentos por etapa (rodada do Developer), contados na trilha gravada no diário, e o limite sobrevive a reinício. O terceiro é recusado (`hop_limit`) sem rodar outro nó.
  - A mesma pergunta na mesma etapa tem o mesmo id. Repetida depois de tratada, não gera segunda consulta: vai ao dono com a resposta já dada.
  - Resposta que acrescenta caminho fora do plano aprovado vira `needs_intervention`, antes de o Developer agir.
  - O orçamento, o tempo e os tokens do projeto são conferidos entre uma etapa e outra, então antes de cada salto.
  - O custo de cada resposta fica no registro.
- **Publicação** ([RM-026](nous/decisoes.md#rm-026)):
  - O registro da demanda recebe o evento real (`handoff`): pergunta, motivo, resultado, resposta, evidências e efeito. O raciocínio do modelo não entra.
  - Pergunta e resposta sem decisão ficam só no histórico interno (`agent_messages.internal_content`, consultável pelo dono com "histórico <código>"). Não vão ao Slack, ao cartão nem ao WhatsApp.
  - Decisão técnica (`decision`) vai ao Slack e ao cartão com o texto real, menos em projeto profissional ou confidencial, onde fica interna.
  - O anúncio genérico ("Preciso de uma decisão técnica", "Decisão técnica enviada nos passos do plano") saiu. Registro antigo sem o evento fica só no histórico interno.
  - O id da transferência entra na chave de deduplicação da etapa, do cartão e das mensagens: duas dúvidas da mesma rodada são eventos distintos, e o replay do mesmo não publica de novo.
  - Decisão do dono sai uma vez, pelo bloqueio: o problema e, quando houver, as alternativas com o efeito de cada uma (`alternatives` na resposta do Supervisor; a saída de escopo já traz as duas opções).
- **Permissões.** Nada na transferência muda dono, conta, projeto ou permissões. Cada nó roda com a própria definição e o mesmo contexto, e o schema descarta campos extras (ferramentas, conta, modo de permissão).

## Debate técnico a pedido

[RM-027](nous/decisoes.md#rm-027). Desligado por padrão (`AGENT_DEBATE_ENABLED=false`) até a avaliação da RM-028.

- **Entrada.** O James marca `consult` com `consultMode: debate`, e o backend só aceita se a mensagem pede discussão (`isExplicitDebateRequest`: debater, discutir, reunir, segunda opinião). "O que é Kafka?" não abre debate, mesmo com o campo.
- **Escopo.** É a mesma regra dos especialistas: em rodada de projeto profissional, a pergunta não sai do escopo. O debate roda na conta pessoal.
- **Participantes.** `DebateOpinionAgent` tem uma definição por perspectiva:
  - arquitetura (Supervisor);
  - implementação (Developer);
  - riscos (Reviewer).

  Nenhum deles tem ferramentas, MCP ou workspace. Todos recebem só o problema descrito, rodam em sequência e não veem a posição dos outros.
- **Síntese.** O `DebateSynthesisAgent` (Supervisor) junta as posições e devolve:
  - recomendação e se houve consenso;
  - premissas;
  - divergências;
  - alternativas;
  - próximo passo.
- **Limites.** `AGENT_DEBATE_MAX_COST_USD` (padrão US$ 1) e `AGENT_DEBATE_TIMEOUT_MS` (padrão 240 s) valem para as quatro chamadas somadas. O participante que falha ou estoura o tempo fica de fora, e a resposta diz que a análise é parcial. Com menos de duas posições não há síntese, e o James avisa que não conseguiu.
- **Saída.** A resposta vai só para o James e para o histórico. Não cria demanda nem job, não chama o planejador e não grava no outbox. "Concordo com a recomendação" não aprova nada, porque não existe plano. Implementar continua no fluxo normal de plano e aprovação.

## Custo e medição

- **Relatório somente leitura** ([RM-020](nous/decisoes.md#rm-020), [como rodar e comparar janelas](nous/medicao-custo.md)): `npm run costs:report -- --from=AAAA-MM-DD --to=AAAA-MM-DD` agrega `agent_executions` por demanda, revisão aprovada, job, agente, modelo e rodada, numa transação `READ ONLY`. Mostra:
  - tráfego conversacional separado do técnico;
  - custo desconhecido separado de zero (Codex, execução sem métricas);
  - retornos do Reviewer, paradas por orçamento e novas tentativas da API;
  - custo por tarefa concluída, p50 e p90 de duração e chamadas por mensagem;
  - uma reconciliação (soma dos jobs = total das execuções).

  Sessão retomada conta só a diferença, porque o SDK informa o acumulado.
- **Modelo por complexidade e risco** ([RM-021](nous/decisoes.md#rm-021)), em `model-policy.ts`. A escolha acontece depois de conta, aprovação e lista profissional, e não mexe em ferramentas nem permissões.
  - Supervisor e Reviewer:
    - complexidade baixa ou média usa o `AGENT_SUPPORT_MODEL`;
    - complexidade alta usa o `ANTHROPIC_MODEL`;
    - efeito externo pedido explicitamente (deploy, publicar, excluir, enviar a terceiros) em projeto profissional também usa o `ANTHROPIC_MODEL`, porque risco é medido separado de esforço.
  - Developer e Documentation ficam no `ANTHROPIC_MODEL`. Trocar o modelo deles é experimento separado (`AGENT_DEVELOPER_MODEL_BY_COMPLEXITY`, desligado), e mesmo ligado nunca desce ao econômico.
  - Tarefa sem complexidade no plano fica no padrão conservador da operação (desenvolvimento = alta).
  - `AGENT_MODEL_POLICY=principal` desliga a política.
  - Cada execução grava em `agent_executions.metadata` a decisão (`modelDecision`: política, complexidade, motivo) e, se cair no Codex, o motivo (`fallbackReason`).
- **Contexto fixo e leituras repetidas** ([RM-022](nous/decisoes.md#rm-022)):
  - `agent-context.footprint.spec.ts` mede o system prompt mais o conhecimento de cada agente e falha se algum passar do teto (medido em 22/12/2026, mais 10%). A conversa curta (James, resumidor, Atlas respondendo) não carrega o planejamento do Atlas.
  - O Supervisor devolve `readings` (caminho, linhas e um fato verificável do que leu). O workflow grava o hash desses arquivos com o plano (`WorkspaceSnapshotPort`, fora de segredos e do workspace) e, antes de cada rodada, marca para o Developer o que mudou, o que não mudou e o que não foi conferido.
  - No Codex, `RunCommand` diz o resultado pelo código de saída e marca como "NÃO verificado" o comando interrompido por tempo ou por excesso de saída. A saída longa mantém o começo e o fim, com o total omitido. No Claude, o próprio Claude Code corta a saída do Bash e informa o código de saída.
  - O relatório de custo mostra quais skills cada agente abriu de fato (`skills`).
- **`maxTurns`**: `npm run agents:check-max-turns` confere o SDK instalado contra uma API falsa local, sem custo. O limite é respeitado e, no corte, `num_turns` vem como limite + 1. Cada execução grava o `maxTurns` com que rodou, e o relatório compara (`turnLimits`).

## Validação e pendências em 21/12/2026

- A suíte completa passou com 529 testes em 55 arquivos antes do ajuste final de latência. Depois do ajuste, passaram 47 testes direcionados de projeto, execução e fila, incluindo a nova verificação de tempo.
- O build, a análise estática e a inicialização em ambiente isolado passaram. A auditoria Git foi verificada com um clone temporário local. A atualização de um origin real continua sem validação.
- O catálogo MCP foi conferido localmente. A leitura de dados do serviço, as contas reais, a migração e o fluxo com PostgreSQL, Redis, Trello e canais externos continuam sem homologação. O ambiente restringiu o acesso ao PostgreSQL com EPERM e não resolveu o DNS do Trello.
- As sete atividades [NOUS-OPS-01 a NOUS-OPS-07](nous-operacoes-trello.json) ficaram pendentes de registro remoto. Nenhum ID real foi confirmado. A verificação em memória reutilizou os sete cartões na segunda passagem. O [comando de reconciliação](../scripts/nous-operacoes-trello.mjs) consulta apenas o quadro NOUS do workspace configurado. Após o build, npm run trello:operacoes faz a prévia e npm run trello:operacoes -- --apply registra os itens ausentes em revisão. O comando interrompe a operação em caso de ambiguidade e preserva cartões existentes.
- Nenhum deploy, push ou alteração de esquema em banco real foi efetuado.

## Arquivos adicionados ou alterados

- `.env.example`
- `CLAUDE.md`
- `docs/arquitetura-operacional.md`
- `docs/arquitetura.md`
- `docs/estado-arquitetura-nous.md`
- `docs/gestao-projetos.md`
- `docs/nous-operacoes-trello.json`
- `docs/tbfernandes-tools.md`
- `knowledge/global/behavior.md`
- `knowledge/global/communication.md`
- `knowledge/global/security.md`
- `knowledge/project-management/kanban.md`
- `package.json`
- `projects.example.json`
- `projects.local.json`
- `scripts/nous-operacoes-trello.mjs`
- `src/modules/agents/learning-path-architect/learning-path-architect.definition.ts`
- `src/modules/agents/study-guide/study-guide.definition.ts`
- `src/modules/conversations/application/use-cases/handle-conversation-message.use-case.ts`
- `src/modules/orchestration/application/dtos/execute-task.dto.ts`
- `src/modules/orchestration/application/dtos/task-execution-output.dto.ts`
- `src/modules/orchestration/application/use-cases/execute-task.use-case.spec.ts`
- `src/modules/orchestration/application/use-cases/execute-task.use-case.ts`
- `src/modules/orchestration/application/workflows/task-execution.workflow.spec.ts`
- `src/modules/orchestration/application/workflows/task-execution.workflow.ts`
- `src/modules/orchestration/application/workflows/workflow-journal.ts`
- `src/modules/orchestration/infrastructure/orchestration-environment.schema.ts`
- `src/modules/orchestration/infrastructure/queue/task-execution.processor.spec.ts`
- `src/modules/orchestration/infrastructure/queue/task-execution.processor.ts`
- `src/modules/orchestration/infrastructure/workflow-step.orm-entity.ts`
- `src/modules/orchestration/orchestration.module.ts`
- `src/modules/project-management/application/services/atlas.service.ts`
- `src/modules/project-management/application/services/mcp-gateway.service.ts`
- `src/modules/project-management/application/services/project-card.builder.ts`
- `src/modules/project-management/application/services/project-execution-message.builder.ts`
- `src/modules/project-management/application/services/project-execution.service.ts`
- `src/modules/project-management/application/services/project-management.spec.ts`
- `src/modules/project-management/application/services/project-resolver.service.ts`
- `src/modules/project-management/application/services/project-snapshot.builder.ts`
- `src/modules/project-management/application/services/project-task-tracker.service.ts`
- `src/modules/project-management/application/services/task-manager.service.ts`
- `src/modules/project-management/application/services/tbfernandes-task.outbox-handler.ts`
- `src/modules/project-management/application/services/trello-card.outbox-handler.ts`
- `src/modules/project-management/domain/entities/project-task.entity.ts`
- `src/modules/project-management/domain/entities/project.entity.ts`
- `src/modules/project-management/domain/ports/project-catalog.port.ts`
- `src/modules/project-management/domain/ports/project.repository.port.ts`
- `src/modules/project-management/domain/ports/strategic-tracker.port.ts`
- `src/modules/project-management/infrastructure/local-project-catalog.ts`
- `src/modules/project-management/infrastructure/nous.cli.ts`
- `src/modules/project-management/infrastructure/persistence/migrations/2026122000004-OperationalPolicy.ts`
- `src/modules/project-management/infrastructure/persistence/project-task.orm-entity.ts`
- `src/modules/project-management/infrastructure/persistence/project.typeorm.repository.ts`
- `src/modules/project-management/infrastructure/project-catalog.ts`
- `src/modules/project-management/infrastructure/tbfernandes.adapter.ts`
- `src/modules/project-management/project-management.module.ts`
- `src/modules/tasks/application/use-cases/create-task.use-case.ts`
- `src/shared/agent-kit/application/services/account-router.ts`
- `src/shared/agent-kit/application/services/operation-policy.spec.ts`
- `src/shared/agent-kit/application/services/policy-engine.ts`
- `src/shared/agent-kit/domain/agent-mcp-server.ts`
- `src/shared/agent-kit/domain/operation-policy.ts`
- `src/shared/agent-kit/infrastructure/anthropic-environment.schema.ts`
- `src/shared/agent-kit/infrastructure/claude-agent-sdk.runtime.spec.ts`
- `src/shared/agent-kit/infrastructure/claude-agent-sdk.runtime.ts`
- `src/shared/agent-kit/infrastructure/codex-tools.ts`
- `src/shared/agent-kit/infrastructure/repository-audit.tool.spec.ts`
- `src/shared/agent-kit/infrastructure/repository-audit.tool.ts`
- `src/shared/agent-kit/infrastructure/secret-file.hook.ts`
- `src/shared/application/secret-text.redactor.ts`
- `src/shared/observability/context/correlation-context.ts`
- `src/shared/outbox/application/services/outbox-dispatcher.service.spec.ts`
- `src/shared/outbox/application/services/outbox-dispatcher.service.ts`

# thiago-agent

Plataforma de agentes de IA (Conversational, Supervisor, Developer, Reviewer, Documentation, Finalizer) orquestrados com LangGraph e executados com o Claude Agent SDK, com entrada por API e WhatsApp.

## Fluxo planejado

1. **WhatsApp** entrega a mensagem ao módulo **conversations**, que guarda o histórico (`conversations`, `conversation_messages`). Cada entrega é reservada pelo id da mensagem (`inbound_events`): a reentrega não decide de novo; se a resposta já estava gravada mas o envio não foi confirmado, ela é reenviada igual. Cada plano do Atlas exibido ao solicitante fica em `plan_revisions` (append-only), que liga conversa, demanda e revisão e guarda a aprovação.
2. **Conversational Agent** (se apresenta ao solicitante como **James**, em tom informal) lê o histórico e devolve a intenção (`chat`, `question`, `idea`, `status`, `request`, `refine`, `approve`, `cancel`, `resume`, `consult`, `restart`), com `projectSlug`, `demandCode` e `note`. O `resolveConversationDecision` valida projeto e código e escolhe a rota: responder, propor ou refinar um plano, passar ao Atlas, descartar, reiniciar o app ou, quando o solicitante aprova, criar a task com o plano aprovado. Sem alvo confiável, a rota vira pergunta sem efeito. A **API** (`POST /tasks`) cria a task direto.
3. **Task Service** cria a task e coloca na fila.
4. **Supervisor** analisa a solicitação e monta o plano de execução; se faltar algo que não dá para assumir, a execução para e as perguntas vão para o solicitante.
   - Dúvida técnica do Developer (Developer → Supervisor) e esclarecimento do Reviewer (Reviewer → Developer) passam por transferência controlada: lista fechada de rotas, resposta tipada e registro no diário, sem mudar permissões (`technical-handoff.ts`).
   - **Roadmap em documento**: "Atlas, siga docs/roadmaps/x.md" faz o Atlas ler o `.md` do projeto (`RoadmapDocumentPort`: realpath dentro do workspace, só `.md`, sem segredo). Cada `## fase` vira uma demanda montada sem modelo (`roadmap-document.parser.ts`, `roadmap-plan.builder.ts`), com uma tarefa por `- [ ]`, em sequência. Aprovação por fase. Ao concluir a tarefa, o item é marcado `[x]` no documento. Ao concluir a fase, o Atlas manda a próxima para aprovar (`onDemandCompleted`). Formato em `docs/roadmaps/README.md`. "Atlas, monte um roadmap de X" faz o Atlas (`ProjectManagerModeEnum.ROADMAP`) escrever um `.md` novo nesse formato em `docs/roadmaps/` (`roadmap-document.renderer.ts`; `RoadmapDocumentPort.create` nunca sobrescreve). Gerar não executa nada: o dono revisa e manda seguir.
   - **Resposta a tarefa parada**: quando uma tarefa de projeto para com pergunta ao dono, a resposta dele (intenção `answer` do James → `responde <código>: <texto>`) cria uma execução nova da **mesma** tarefa com a pergunta e a resposta no pedido (`ProjectExecutionService.answer`); nunca vira demanda nova. `retoma <código>` numa tarefa que espera resposta mostra a pergunta.
   - **Worktree por tarefa** (`GitWorktreeTaskWorkspaceAdapter`, `TaskWorkspacePort`): tarefa de projeto com diretório git roda em `AGENT_TASK_WORKTREES_PATH/<repo>/<código>` (padrão `../nous-worktrees`), na branch `nous/<código>` criada a partir do ramo padrão do origin, com o `node_modules` do repositório por link. Retomada reaproveita o worktree. Ao concluir com revisão aprovada, as alterações viram um commit na branch e a mensagem final diz a branch e o commit; nada é enviado (push) daqui. Sem git ou com falha, a tarefa segue no diretório do projeto, como antes. Assim o Developer nunca mexe na pasta que está rodando.
   - **Fila por projeto** (`project-queue.builder.ts`): só uma tarefa do projeto anda por vez. A que tem execução e não terminou (na fila, rodando ou parada) segura a fila, e concluir ou cancelar libera a próxima, na ordem de aprovação. Tarefa em que o Developer parou sem entregar (`ownerDecision`) fica bloqueada com a pergunta, não conta como concluída.
   - Se o plano for um roadmap/plano de estudos (`track: learning_roadmap`), vai para o **Learning Path Architect** em vez do Developer: monta o roadmap com arXiv e Context7, registra metas, marcos, estudos, materiais, tarefas e a nota do roadmap no tbfernandes (sem excluir nada) e escreve ele mesmo a resposta final (sem Reviewer, Documentation e Finalizer).
5. **Developer Agent** implementa (Claude Agent SDK).
6. **Reviewer Agent** analisa as alterações e devolve ao Developer se necessário. Começa pelo `git diff`/`git status`/`git log` (únicos comandos git liberados, só leitura). Se o workspace não for repositório git, revisa a partir da lista de arquivos alterados.
   - O Developer de código declara a verificação (critérios, comandos com código de saída, lacunas) e responde a cada ponto da revisão (corrigido ou contestado com evidência). Entrega sem verificação completa sai com aviso na mensagem final; divergência que persiste vira pergunta ao responsável (ver `docs/arquitetura-operacional.md`).
   - Pedido que começa com "valide/teste/homologue/reproduza/rode os testes" é a operação `validation` (`track: validation`): o Developer roda como QA (`ValidationDefinition`), lê e roda comandos, grava só o relatório em `docs/validacao/` e arquivos de teste em `storage/validation/` (hook de operação + journal) e vai direto ao Finalizer. Exige cartão confirmado.
   - Só código (`track: development`) ou arquivo alterado passa por Reviewer e Documentation. Pesquisa (`research`) e envio de texto aprovado (`text_delivery`) usam perfis próprios do Developer (`ResearchDefinition`, `TextDeliveryDefinition`) e vão direto ao Finalizer (`routeAfterDevelopment`).
7. **Documentation Agent** atualiza a documentação após a validação.
8. **Finalizer** escreve a resposta em tom de conversa; ela volta pelo canal de origem e entra no histórico da conversa. Roda num modelo mais leve, `AGENT_FINALIZER_MODEL` (padrão `sonnet`), em vez do `ANTHROPIC_MODEL`.
   - Quando o solicitante pede explicitamente para receber um arquivo (qualquer tipo), o Developer devolve `attachments` no relatório e, depois da mensagem final, cada arquivo é enviado pelo WhatsApp, na ordem da lista (a falha de um não impede os outros).
   - Por padrão o arquivo vai para o solicitante. Com `recipientPhone` no anexo (pedido explícito do dono), o `SendWhatsAppDocumentUseCase` (via `WhatsAppRecipientAuthorizerService`, compartilhado com o `SendWhatsAppMessageUseCase`) só envia a outro contato se o solicitante for o dono (`WHATSAPP_OWNER_PHONE`, número resolvido do chat, inclusive LID) e o número existir no WhatsApp (com e sem o 9, resolvidos com `onWhatsApp`); o dono manda para qualquer número. Se o destino for o próprio solicitante, volta ao chat dele. Não-dono é recusado: `RECIPIENT_PROTECTED` se o destino estiver em `WHATSAPP_PROTECTED_PHONES` (o dono entra sempre), senão `REQUESTER_NOT_OWNER` (LID sem mapeamento conta como não-dono). Se falhar, recusa com warn `whatsapp.document.recipient_rejected` (só motivo e 4 últimos dígitos) e aviso em texto ao solicitante, sem derrubar a task; o aviso de arquivo inválido também vai para o solicitante, nunca para o terceiro.
   - Mensagens de texto a terceiros (pedido explícito do dono): o Developer devolve `messages` (`{ recipientPhone, text }`) → `TaskNotifierPort.notifyMessage` → `SendWhatsAppMessageUseCase` com `recipientPhone`, mesmas regras do `WhatsAppRecipientAuthorizerService`. Enviadas em ordem depois da mensagem final e antes dos anexos, sem entrar no histórico; falha gera `task.message.failed` sem derrubar a task.
   - O tipo sai da extensão (`whatsapp-file-message.builder.ts`): jpg/png/webp vão como foto, mp4/3gp como vídeo, mp3/ogg/opus/m4a/aac como áudio (a legenda segue em texto logo depois, porque áudio não tem legenda) e o resto como documento com o mimetype certo (`application/octet-stream` se a extensão não for conhecida). Arquivo de outro lugar do PC é copiado pelo Developer para `storage/documents` antes do envio; o prompt dele proíbe credenciais e segredos.
   - Só são enviados arquivos dentro de `WHATSAPP_DOCUMENT_ALLOWED_DIRS` (padrão: `/home/thiagobfer/dev/agent-workspace` e `storage/documents`), checados com realpath (sem escapar por `../` ou symlink). Se o arquivo for inválido, o solicitante recebe um aviso em texto.

**Restart**: com a ação `restart`, o `ReceiveWhatsAppMessageUseCase` envia a resposta e chama o `RestartApplicationUseCase` (módulo `system`), que roda `scripts/restart.sh`: compila e, se o build passar, faz o restart desacoplado do app (`pm_id` presente liga o modo `--detach`) e grava o resultado confirmado em `storage/logs/restart.log`: `OK` só com pid novo, único na porta, respondendo HTTP e vivo após 12s, senão `FALHA` com o motivo. Se o build falhar, o solicitante recebe o final do erro e o app segue na versão atual. Fora do pm2 o restart é recusado.

**Inicialização**: no primeiro `connection: 'open'` de cada processo, o James manda "James trouxe a salada de fruta e está on-line às HH:mm do dia DD/MM" (horário de São Paulo) para `WHATSAPP_STARTUP_NOTIFY_PHONE`, com o JID validado por `onWhatsApp`. Reconexões não reenviam.

**Acesso total** (`AGENT_FULL_ACCESS=true`, decisão do dono): os agentes rodam sem checagem de permissão e com as pastas de `AGENT_ADDITIONAL_DIRECTORIES`. Em tarefa de projeto aprovada (pessoal ou profissional), o `applyPolicy` ainda confere projeto, cartão, aprovação e agentes do projeto; depois disso o Developer e a Documentation recebem todas as ferramentas (Read, Write, Edit, Bash, WebSearch, WebFetch), qualquer que seja a operação. O Reviewer segue só leitura e o Finalizer sem ferramentas; o Atlas e os especialistas confinados (`confinedTo`) ficam de fora. Os hooks de comando destrutivo e de arquivo de segredo continuam valendo.

**Acesso root** (`AGENT_ROOT_ACCESS=true`, decisão do dono em 23/12/2026, só junto com `AGENT_FULL_ACCESS`): os agentes com acesso total rodam sem o `destructive-command.hook.ts` (sudo, `rm -r`, `git push` etc. liberados). O hook de arquivo de segredo continua, e o Reviewer, o Finalizer, o Atlas e os confinados ficam de fora. Para o sudo funcionar sem senha, o dono configura o sudoers. Vale só para o runtime Claude.

**James irrestrito** (decisão do dono em 24/12/2026, regra fixa em `.claude/rules/09-james-acesso-irrestrito.md`): na conversa individual com o dono, o James roda com todas as ferramentas, `bypassPermissions` e **sem** os hooks de comando destrutivo, de segredo e de operação, independente de `AGENT_FULL_ACCESS`/`AGENT_ROOT_ACCESS`. Pedido de coisa na máquina ele faz na hora e conta o resultado; demanda de projeto continua com o Atlas. Outro contato segue com o James só de leitura. Não restringir sem o dono pedir.

**Plano pessoal**: os `.jsonl` em `PROFILE_PATH` (padrão `storage/profile/`, fora do Git) são lidos pelo módulo `profile` a cada pergunta, sem cache e sem RAG (`ProfileJsonlSourceAdapter`; pula linha inválida e `indexar: false`). Na rodada do dono o James ganha `perfil_sumario` (id, capítulo, título, tipo, status, perguntas) e `perfil_ler` (texto por ids ou capítulo), com o aviso de que proposta e exemplo não são coisa feita. Trocar o arquivo vale na próxima pergunta.

O backend seleciona a conta e o modelo por etapa em routeAccount. A conta profissional exige projeto profissional com account=work, slug em AGENT_WORK_PROJECTS, etapa técnica autorizada e aprovação válida; as exceções são o Atlas planejando e o James conversando sobre projeto profissional (routeContextProjectAccount), que usam a conta de trabalho sem executar nada. O escopo da conversa sai do texto antes do prompt (conversation-scope.builder.ts): o James só vê o histórico, o plano e a lista do projeto em foco e, se a conta de trabalho falhar, a rodada para em vez de ir à conta pessoal. A seleção fica registrada em agent_executions.metadata. Consulte [a política operacional](docs/arquitetura-operacional.md).

**Áudio recebido**: depois da allowlist, o `ReceiveWhatsAppMessageUseCase` baixa o áudio em memória (`downloadAudio` no adapter do Baileys, com tempo limite `WHATSAPP_AUDIO_DOWNLOAD_TIMEOUT_MS` e recusa prévia acima de `WHATSAPP_AUDIO_MAX_BYTES`) e chama o `TranscribeAudioUseCase` (módulo `transcription`). Ele transcreve localmente com ffmpeg + whisper.cpp (`WhisperCppAudioTranscriberAdapter`, via `execFile`, em pasta temporária apagada no fim). O texto segue no mesmo `HandleConversationMessageUseCase` de uma mensagem digitada. Qualquer falha (download, áudio inválido, grande demais, tempo esgotado, ferramenta ausente, transcrição vazia) manda ao remetente um aviso fixo de que não deu para transcrever, sem chamar o James. Os logs `audio.transcription.*` levam só metadados, nunca o áudio nem o texto. Variáveis e instalação: README, seção "Áudios recebidos".

**Contatos**: quem manda mensagem ao James em conversa individual é salvo na tabela `contacts` (módulo `contacts`, `RegisterContactUseCase`), com telefone único, nome do perfil do WhatsApp e primeiro/último contato. Vale também para áudio e foto, e para quem não está em `WHATSAPP_ALLOWED_PHONES`. LID sem número conhecido não é salvo (`whatsapp.contact.phone_unknown`); falha ao salvar não impede a resposta.

**Modelo por tarefa**: `economyModel: true` na definição usa `AGENT_ECONOMY_MODEL` (padrão `haiku`; no Codex, `AGENT_CODEX_ECONOMY_MODEL`). Vale para James, Study Guide, Masters Advisor, pesquisa e envio de texto. Supervisor e Reviewer usam `AGENT_SUPPORT_MODEL` (padrão `sonnet`), menos em projeto de complexidade alta, com efeito externo em projeto profissional e na revisão sem projeto, que ficam no `ANTHROPIC_MODEL` (`model-policy.ts`; `AGENT_MODEL_POLICY=principal` desliga; a decisão fica em `agent_executions.metadata.modelDecision`). Developer de código, Documentation e Learning Path Architect usam o `ANTHROPIC_MODEL` (trocar o do Developer é experimento separado, `AGENT_DEVELOPER_MODEL_BY_COMPLEXITY`, desligado). Cada execução no Claude tem teto de `AGENT_MAX_BUDGET_USD` (padrão US$ 5); estourar bloqueia a tarefa para o dono, sem retentativa automática. No Codex o limite é o `maxTurns`.

**Tela do computador**: pedidos diretos do dono ("tira um print da minha tela", "abre o Firefox e tira um print") são reconhecidos por `desktop-command.parser.ts` e executados pelo `KdeDesktopAdapter` (módulo `system`), sem passar por agente. Só o `WHATSAPP_OWNER_PHONE` pode usar, e o app precisa rodar na sessão gráfica (Spectacle e gtk-launch).

**Conhecimento dos agentes**: textos compartilhados ficam em `knowledge/**/*.md` e são lidos pelo módulo `knowledge` (`FindKnowledgeByIdsUseCase`). Cada agente declara os ids em `knowledge` na definição; o `AgentContextComposerService` (agent-kit) acrescenta só esses ao system prompt, a cada execução. Id inválido ou inexistente falha a execução antes de chamar o modelo. Como adicionar: `knowledge/README.md`.

**Skills dos agentes**: métodos que só algumas tarefas pedem ficam em `capabilities/skills` e são abertos sob demanda pela ferramenta `Skill` do SDK. Cada agente só enxerga as que declara em `skills` na definição, e o system prompt dele diz quando abrir. Origem, versão e hash ficam em `capabilities/skills.lock.json`, conferidos pelo `npm test`. Como adicionar: `capabilities/README.md`.

**Integrações**: MCPs, credenciais e permissões por agente estão em `docs/mcp-integrations.md`. Forgejo e Postgres (só leitura) ficam desligados até as variáveis serem preenchidas. A busca acadêmica (OpenAlex e Crossref) é ferramenta do próprio processo, em `src/modules/agents/academic-search/`.

**Comandos destrutivos**: `destructive-command.hook.ts` nega no `Bash` dos agentes comandos como `git push`, `git reset --hard`, `sudo`, `DROP TABLE`, `rm -r` fora da pasta e `--output` em `git diff`/`git log` (escreve em disco), mesmo com `AGENT_FULL_ACCESS`. É uma rede de segurança por padrões de texto, não um sandbox.

**Arquivos de segredo**: `secret-file.hook.ts` nega `Read`/`Write`/`Edit`/`Glob`/`Grep`/`Bash` em `.env` e `.env.*` (menos `.env.example`), `~/.ssh`, `~/.gnupg`, `~/.aws`, `~/.config/gh`, `*.pem`, `*.key`, `id_rsa`/`id_ed25519`, `credentials.json`, `.credentials.json`, `.git-credentials`, `.netrc`, `.pgpass`, `~/.codex/auth.json` e `.whatsapp-auth`, para todos os agentes e mesmo com `AGENT_FULL_ACCESS`. No `Grep` só `path`/`glob` contam (o `pattern` é regex de conteúdo); no `Bash`, qualquer comando que cite um desses caminhos é negado, seja qual for o verbo. A mensagem de bloqueio não mostra caminho nem conteúdo. No runtime Codex, a mesma `isSecretPath` bloqueia `Read`/`Write`/`Edit` e filtra os resultados de `Glob`/`Grep` (exclusões `SECRET_PATH_EXCLUDE_GLOBS` no `rg`). É rede de segurança por texto, não sandbox, e `git diff`/`git log -p` ainda mostram arquivos protegidos que estejam versionados.

**Git do Reviewer**: no Claude Agent SDK, `allowCommand('git diff:*')`, `git status:*` e `git log:*` em `DONT_ASK`; qualquer outro git é negado. Com `AGENT_FULL_ACCESS` o SDK ignora `allowedTools`, e git de escrita só é barrado quando está no `destructive-command.hook.ts` (`push`, `reset --hard`, `clean -f`). No Codex, a ferramenta `GitCommand` aceita só as formas exatas `git diff`, `git status` e `git log` (sem argumentos livres), roda no `bwrap` com o workspace só leitura, sem pager, sem locks opcionais, com timeout e saída limitada.

**Especialistas**: perguntas de dois assuntos são respondidas na hora, sem plano nem task. O Conversational usa a ação `consult` e o `HandleConversationMessageUseCase` chama o **Study Guide** (estudo de engenharia de agentes) ou o **Masters Advisor** (mestrado PPGCC-CM da UTFPR); a resposta do especialista é a que vai para o solicitante. Eles pesquisam em `library/<coleção>`, baixada com `npm run library:sync` (ver `library/README.md`), e ficam presos a essa pasta e aos sites oficiais (`confinedTo`), mesmo com `AGENT_FULL_ACCESS`. O Study Guide também lê e avança, a pedido, o progresso da meta "Trilha de Engenharia de Agentes" no tbfernandes (etapas detalhadas em `library/agent-engineering/trilha.md`), sem criar nem apagar nada. Montar ou registrar roadmap continua com o Learning Path Architect.

**Debate técnico**: desligado por padrão (`AGENT_DEBATE_ENABLED`). Quando o dono pede explicitamente que a equipe discuta uma decisão, o James usa `consult` com `consultMode: debate` e o `TechnicalDebateService` (módulo `conversations`) colhe em sequência três posições independentes: arquitetura (Supervisor), implementação (Developer) e riscos (Reviewer). Os participantes não têm ferramentas. Depois o Supervisor faz a síntese, com recomendação, premissas, divergências, alternativas e próximo passo. Há teto de custo e de tempo, e a análise sai parcial quando falta participante. O debate não cria tarefa, não altera nada e não publica nada; implementar continua pelo plano e pela aprovação.

Durante a execução, o solicitante recebe avisos de andamento depois do Supervisor, do Developer e do Reviewer (`task-progress-message.builder.ts`), que também entram no histórico.

## Estado atual

Somente a base: kernel `src/shared/` (exceções, configuração, `BaseRepository` com findMany paginado, resposta HTTP, observabilidade, `agent-kit` com telemetria de execuções) e o esqueleto de pastas de `src/modules/{tasks,whatsapp,orchestration,agents}`.

## Regras (obrigatórias)

As regras em `.claude/rules/` são carregadas automaticamente e prevalecem sobre convenções genéricas (inclusive as das skills `nestjs-*`, por exemplo o sufixo `DTO` em vez de `Dto`):

- `00-architecture.md` — hexagonal + modular, camadas, ports, comunicação entre módulos
- `01-clean-code.md` — padrões de código do autor
- `02-naming.md` — nomes de arquivos e classes
- `03-errors-and-responses.md` — `DomainException`, `ResponseDTO`
- `04-dtos-and-validation.md` — Joi, DTOs, env
- `05-persistence.md` — entidade de domínio x ORM entity, repositórios, transações
- `06-agents-and-workflows.md` — agent-kit, agentes, LangGraph
- `07-testing.md` — Vitest
- `08-observability.md` — logs em texto com cores, CorrelationContext, telemetria de agentes (AgentExecution)
- `09-james-acesso-irrestrito.md` — James sem restrição na rodada do dono (decisão fixa, não alterar)

## Skills do projeto

- `new-module` — cria/preenche um módulo hexagonal
- `new-use-case` — caso de uso + DTOs + teste
- `new-agent` — agente sobre `BaseAgent`
- `new-workflow` — workflow LangGraph com `BaseWorkflow` + `createAgentNode`
- `systematic-debugging` — achar a causa raiz antes de corrigir (de obra/superpowers, MIT)
- `verification-before-completion` — só dizer que está pronto com a prova na mão (idem)

## Comandos

- `npm run start:dev` — desenvolvimento (precisa de Postgres e Redis, ver `.env.example`)
- `npm run build` / `npm test` / `npm run lint` / `npm run format`
- `npm run skills:check` — confere as skills dos agentes contra o lock (`-- --update` regrava os hashes depois de revisar)
- `npm run agents:eval:debate` — compara consulta individual e debate em 3 problemas sintéticos (gasta tokens; `EVAL_MAX_USD`; tabela em `storage/evals/`)
- `npm run agents:eval` — compara os agentes com e sem as capacidades no modelo real (gasta tokens; `EVAL_REPEATS=3` repete; resultado em `storage/evals/`)
- `npm run agents:eval:james` — acerto de intenção do James no dataset sintético `evals/datasets/james-intents.v1.json` (gasta tokens; teto `EVAL_MAX_USD`, padrão 2). Cenários offline de conversa e aprovação: `test/scenarios/` (ver `docs/nous/cenarios.md`)
- `npm run library:sync` — baixa de novo as fontes dos especialistas (`library/`)
- `./scripts/restart.sh [--instance --ecosystem --port --timeout --detach --skip-build]` — compila, reinicia no pm2 e só sai 0 com `OK` quando o app volta a responder na porta (`FALHA` e saída 1 se não; logs em `storage/logs/`). Instância de teste isolada: `./scripts/restart-test-instance.sh setup|start|restart|status|teardown` (ver README)
- `npx pm2 logs thiago-agent` / `npx pm2 status` — acompanhar o app rodando pelo pm2

@AGENTS.md

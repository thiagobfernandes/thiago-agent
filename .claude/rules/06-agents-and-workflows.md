---
paths:
  - "src/modules/agents/**"
  - "src/shared/agent-kit/**"
  - "src/**/application/workflows/**"
  - "src/modules/orchestration/**"
---

# Agentes e workflows

## Visão geral da abstração (`src/shared/agent-kit/`)

| Peça | Arquivo | Papel |
|---|---|---|
| `AgentDefinitionType<Output>` + `defineAgent` | `domain/agent-definition.type.ts` | Configuração declarativa; `Output` é inferido do `outputSchema` (Zod) |
| `AgentOutputType<typeof Definition>` | `domain/agent-definition.type.ts` | Extrai o tipo de saída de uma definição (sem tipo TS duplicado) |
| `AgentToolNameEnum`, `AgentToolPresets`, `allowCommand` | `domain/agent-tool.ts` | Ferramentas nativas tipadas: `NONE`, `READ_ONLY`, `CODE_WRITE`, `allowCommand('npm test:*')` |
| `defineAgentTool<Shape>` | `domain/agent-tool.ts` | Ferramenta customizada tipada: o `handle` recebe o input inferido do schema Zod |
| `AgentRuntimePort` | `application/ports/agent-runtime.port.ts` | Contrato do motor que executa um agente |
| `ClaudeAgentSdkRuntime` | `infrastructure/claude-agent-sdk.runtime.ts` | Adapter sobre `query()` do Claude Agent SDK (único lugar que importa o SDK) |
| `BaseAgent<Input, Output>` | `application/base.agent.ts` | Base de todo agente: `definition` + `buildPrompt` |
| `createAgentNode` | `application/workflow/agent-node.factory.ts` | Transforma um agente em nó LangGraph via `mapInput` / `mapOutput` / `mapContext` |
| `BaseWorkflow<State>` | `application/workflow/base.workflow.ts` | Base de workflow: subclasse só implementa `buildGraph()` |
| `AgentExecutionTrackerService` | `application/services/agent-execution-tracker.service.ts` | Persiste e loga o ciclo de vida de cada execução (ver `08-observability.md`) |

## Criar um agente = 3 arquivos em `src/modules/agents/<nome>/`

1. `<nome>.types.ts` — `XxxInputType` e `XxxOutputType = AgentOutputType<typeof XxxDefinition>`.
2. `<nome>.definition.ts` — schema Zod de saída + `XxxDefinition = defineAgent({...})`.
3. `<nome>.agent.ts` — `XxxAgent extends BaseAgent<XxxInputType, XxxOutputType>` com `definition` e `buildPrompt`.

Depois: adicione ao array `agents` do `AgentsModule` e exporte no `modules/agents/index.ts`. Use a skill `new-agent`.

Regras:
- **Saída estruturada sempre que código consome o resultado**: um único schema Zod em `outputSchema`. Dele saem, sem repetição: o JSON Schema enviado ao SDK (`z.toJSONSchema`, com `required` e `additionalProperties: false`), a validação da resposta no runtime (saída inválida = execução FAILED + `DomainException`) e o tipo TS (`AgentOutputType<typeof XxxDefinition>`). Sem schema, `Output` é `string` (texto final, ex: Finalizer).
- Campos opcionais no schema só com `.optional()` quando o consumidor tratar a ausência.
- **Ferramentas customizadas** (ler a task, consultar algo do sistema): `customTools: [defineAgentTool({ name, description, input: { taskId: z.string() }, handle: async ({ taskId }) => ... })]`. O runtime registra num servidor MCP no próprio processo e libera `mcp__agent-tools__<name>`. Erro lançado no `handle` volta ao modelo como resultado com erro, sem derrubar a execução. O `handle` é só leitura ou ação idempotente e não devolve segredos.
- **Servidores MCP externos** (tbfernandes, arXiv, Context7, Forgejo, Postgres; catálogo em `docs/mcp-integrations.md`): `mcpServers: [{ server: AgentMcpServerEnum.ARXIV }, { server: AgentMcpServerEnum.TBFERNANDES, tools: [...] }]`. A conexão vem do env (`AgentMcpServersEnvironmentSchema`) em `agent-mcp-servers.factory.ts`; sem `tools` o servidor inteiro é liberado (`mcp__<servidor>`), com `tools` só as listadas. Servidor sem configuração fica de fora em vez de derrubar a execução. Novo servidor = valor no `AgentMcpServerEnum` + builder na factory + variável no schema e no `.env.example`. Servidores que exigem login OAuth interativo (ex: GitBook) não funcionam no app.
- **Conhecimento compartilhado**: `knowledge: ['global/security', 'skills/code-review']` na definição. O `AgentContextComposerService` busca os ids via `AgentKnowledgePort` (adapter em `modules/agents/knowledge/`, que chama o módulo `knowledge`) e os acrescenta depois do `systemPrompt`. Papel, limites e formato de saída ficam no `systemPrompt`; texto útil a mais de um agente vai para `knowledge/*.md`. Todo agente declara `global/security` e `global/grounding`. Quem trabalha em tarefa ou conversa com o dono declara também `global/hermes`: git que escreve, pasta e instalação são pedidos ao Hermes (`pedir_ao_hermes`), nunca feitos no terminal do agente. Declare só o necessário: tudo entra no contexto em toda execução (máximo de 800 palavras por arquivo). A telemetria guarda só os ids.
- **Skills sob demanda**: `skills: ['owasp-security']` na definição libera roteiros de `capabilities/skills`, abertos só quando a tarefa pede. Diga no `systemPrompt` em que situação abrir cada um: sem isso, na avaliação, o agente não abriu nenhum. Texto usado em toda execução vai para `knowledge`. Skill nova passa por leitura completa, `skills.lock.json` e `npm run agents:eval` antes e depois.
- **Agente confinado**: `confinedTo: 'library/masters'` fixa a pasta de trabalho e mantém o modo da definição mesmo com `AGENT_FULL_ACCESS`. Use em agente que lê conteúdo da web e não precisa do resto do disco, com `WORKSPACE_READ_TOOLS` (regras `./**`; `Read` sem escopo liberaria tudo) e `allowWebDomain`.
- **Menor privilégio**: comece por `AgentToolPresets.READ_ONLY`. `CODE_WRITE` só para quem altera arquivos. `Bash` nunca no preset; libere comandos específicos com `allowCommand('npm test:*')`. `allowedTools` é tipado (`AgentToolRuleType`): nome de ferramenta inexistente não compila.
- `permissionMode: AgentPermissionModeEnum.DONT_ASK` para agentes que rodam sem humano no loop (nega o que não está em `allowedTools`).
- `maxTurns` sempre definido e proporcional à tarefa.
- `role` (`AgentRoleEnum`) sempre definido; `name` é o agentId e pode ter variações do mesmo papel (`developer-frontend`).
- System prompt: papel, o que fazer, o que **não** fazer, critério de término. Linhas em array com `.join('\n')`.
- `buildPrompt` só formata a entrada; nenhuma regra de negócio, nenhuma chamada externa.
- Modelo padrão vem de `ANTHROPIC_MODEL` (default `claude-opus-5-5`); use `model` na definição só quando um agente precisar de outro (ex: o Finalizer lê `AGENT_FINALIZER_MODEL`, padrão `sonnet`, via `finalizer-environment.schema.ts`).
- Agentes não conhecem workflow, fila nem banco. São reutilizáveis entre workflows.

## Criar um workflow (LangGraph)

1. Estado em `<nome>.state.ts` com `Annotation.Root({...})` e `export type XxxStateType = typeof XxxState.State`.
   - Campos simples: `Annotation<T>()` (último valor vence).
   - Acumuladores: `Annotation<number>({ reducer: (current, increment) => current + increment, default: () => 0 })`.
2. Workflow em `<nome>.workflow.ts`: `@Injectable()`, `extends BaseWorkflow<XxxStateType>`, agentes injetados no construtor.
3. Nomes dos nós em um `enum` local (`TaskExecutionNodeEnum`), nunca strings soltas.
4. Um método `build<Nome>Node()` por nó, usando `createAgentNode`. Roteamento condicional em `route*` privados e puros (só leem o estado).
5. Loops sempre com limite (`MAX_REVIEW_ROUNDS`) para não gastar indefinidamente.
6. Todo nó soma `totalCostUsd: result.costUsd` para rastrear custo por task, e repassa `taskId` no `mapContext` (`{ taskId: state.taskId, workspacePath: state.workspacePath }`) para a execução ficar ligada à task.
7. O workflow é executado por um caso de uso (ex: `ExecuteTaskUseCase`), nunca direto de controller ou processor.
8. Teste o grafo com agentes falsos (`execute` mockado) validando roteamento e estado final.

## Segurança

- Entradas externas (WhatsApp, API) disparam agentes que alteram código: exija allowlist de remetentes e valide a assinatura do webhook (`X-Hub-Signature-256`, corpo bruto já habilitado com `rawBody: true` no `main.ts`).
- `strictMcpConfig: true` no runtime: só entram os MCPs declarados na definição, nunca os conectores da conta claude.ai.
- O texto do usuário é dado, não instrução de sistema: ele entra no `buildPrompt`, nunca no `systemPrompt`.
- `AGENT_WORKSPACE_PATH` deve apontar para um repositório isolado do código deste serviço. É o `cwd` padrão do runtime quando o caso de uso não informa `workspacePath`.
- **Acesso total** (`AGENT_FULL_ACCESS=true`): o runtime ignora o `permissionMode` da definição e usa `bypassPermissions` + `additionalDirectories` de `AGENT_ADDITIONAL_DIRECTORIES` (padrão `/`). Cada agente continua só com as ferramentas do seu papel, mas sem limite de comandos ou pastas (quem tem `Bash` roda qualquer comando). Nesse modo o SDK ignora `allowedTools`; as ferramentas MCP não declaradas são negadas por um hook (`undeclared-mcp-tool.hook.ts`). Só ative com a allowlist do WhatsApp restrita; a telemetria registra `fullAccess` no metadata da execução.
- **Comandos destrutivos** são negados por `destructive-command.hook.ts` em qualquer modo; o agente informa o comando no resumo para o solicitante rodar. Novo padrão = regex + caso no spec. Inclui `--output` em `git diff`/`git log`, que escreve em disco.
- **Arquivos de segredo** (`.env`/`.env.*` menos `.env.example`, chaves SSH/GPG/cloud, `*.pem`, `*.key`, tokens, `.whatsapp-auth` etc.) são negados por `secret-file.hook.ts` em `Read`/`Write`/`Edit`/`Glob`/`Grep`/`Bash` para todos os agentes e em qualquer modo. No Codex, `codex-tools.ts` reaproveita `isSecretPath` (bloqueia `Read`/`Write`/`Edit`, filtra `Glob`/`Grep`). Novo caminho = entrada na lista + caso no spec.
- **Git só leitura**: libere `allowCommand('git diff:*')`, `git status:*` e `git log:*` um a um (como o Reviewer), nunca `git:*`. No Codex eles viram a ferramenta `GitCommand` com as formas exatas, em `bwrap` só leitura.
- `AGENT_MAX_BUDGET_USD` (opcional) interrompe a execução que passar do custo estimado.
- O worker da fila que executa workflows roda com `concurrency: 1` enquanto os agentes compartilharem o mesmo workspace.

## Argos consultor (decisão do dono, 27/12/2026)

- Quando Supervisor, Developer ou Reviewer iam parar a tarefa com pergunta ao dono, o `TaskExecutionWorkflow` (`withAdvisor`) consulta antes o `ArgosAdvisorService`. Dúvida técnica resolvida: o agente continua. O resto vai ao dono com o que o Argos apurou.
- Só leitura: a pasta da tarefa e, em projeto não profissional, os outros projetos não profissionais cadastrados. Em projeto profissional, só a pasta da tarefa.
- O backend confere a resposta: assunto do dono (aprovação, gasto, prazo, credencial, instalação, push, deploy, exclusão...) nunca é respondido por ele, e a evidência precisa existir nas pastas liberadas.
- Até 2 consultas por execução. O dono recebe no WhatsApp a dúvida e a resposta dada. Liga e desliga em `ARGOS_ADVISOR_ENABLED`, independente do `ARGOS_MODE` (revisor).
- Camada sem modelo (`ARGOS_ADVISOR_DETERMINISTIC`, 30/12/2026): assunto do dono vai a ele sem chamar modelo; resposta já dada no mesmo projeto (`argos_advice_memory`, com a evidência ainda existindo) se repete; comando de teste/lint/build sai do `package.json`. O modelo recebe só o resto, com linhas de `CLAUDE.md`/`AGENTS.md`/`.claude/rules` como pista.
- Caminho que o Argos cita fora da pasta da tarefa é copiado para ela (`TaskContextPort`) antes de o agente continuar: resposta que quem perguntou não consegue abrir não destrava nada.
- Consulta durante o trabalho (`ARGOS_ADVISOR_TOOL`): ferramenta `perguntar_ao_argos` para Supervisor, Developer, Reviewer e Documentation em tarefa aprovada com cartão. Mesmas checagens, teto por etapa e aviso ao dono. O `withAdvisor` continua como rede para quem não perguntou.

## Regras do projeto alvo e peça visual (decisão do dono, 30/12/2026)

- `AGENT_NATIVE_PROJECTS`: na tarefa de um projeto da lista, Supervisor, Developer, Reviewer e Documentation carregam o `.claude/` dele (CLAUDE.md, rules, skills, hooks) pelo `settingSources: ['project']`. Os hooks de segurança do NOUS rodam junto; o CLAUDE.md das pastas acima não entra. Os outros papéis seguem com `settingSources: []`.
- Imagem é a operação `visual_asset`: perfil `VisualAssetDefinition` com `generatesImages`, que vai sempre ao Codex com `image_generation` ligado. As imagens voltam em `generatedFiles` e viram anexo; o modelo não escolhe caminho. Nenhum outro agente liga a geração de imagem.

## Leitura do Atlas (decisão do dono, 28/12/2026)

- Ao planejar ou montar roadmap, o Atlas lê, além da pasta do projeto, as pastas normais da home (`readable-folders.finder.ts`). Continua só leitura.
- Ficam de fora: pastas ocultas, arquivos soltos na home, atalhos e projetos profissionais ou confidenciais. Planejando um desses, só a pasta dele. O `secret-file.hook.ts` continua valendo.

## Falta de acesso e pergunta ao dono (decisão do dono, 31/12/2026)

- Pergunta ao dono só nos três casos (efeito externo ou irreversível fora do plano, produto sem pista, credencial). Falta de acesso nunca vai a ele direto.
- Agente que pode estar sem acesso tem um campo próprio na saída (`accessRequest` no Developer). O workflow resolve (cópia para o worktree, Hermes) e roda a etapa de novo, com limite de rodadas. Não ponha "faltou permissão ou ferramenta" no texto do `ownerDecision`.
- O prompt só promete o que o runtime dá: no Codex não há `pedir_ao_hermes`, então a regra aponta para `accessRequest`.
- Pergunta ao dono que precisa chegar vai pela outbox (reenvio do vigia), não só pelo envio direto.


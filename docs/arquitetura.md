# Arquitetura do NOUS e seus agentes

Visão geral do projeto `thiago-agent`: como uma mensagem vira resposta, o que cada agente faz e onde fica cada coisa no código. Os detalhes de cada assunto estão nos arquivos indicados em cada seção.

## 1. Em uma frase

Plataforma de agentes de IA que recebe pedidos pelo WhatsApp ou pela API. O **James** conversa com quem pede, e quando um plano é aprovado ele vira uma _task_. A task roda numa fila e passa por uma equipe de agentes orquestrada com **LangGraph**, que executa com o **Claude Agent SDK**.

## 2. Stack

| Camada               | Tecnologia                                                              |
| -------------------- | ----------------------------------------------------------------------- |
| Aplicação            | NestJS (ESM), TypeScript                                                |
| Banco                | PostgreSQL + TypeORM (`DB_SYNCHRONIZE` cria as tabelas)                 |
| Fila                 | BullMQ + Redis                                                          |
| WhatsApp             | Baileys (conexão por QR code, sem API oficial)                          |
| Orquestração         | LangGraph.js                                                            |
| Execução dos agentes | Claude Agent SDK; Codex local quando a cota do Claude acaba             |
| Validação            | Joi (HTTP e variáveis de ambiente), Zod (saída estruturada dos agentes) |
| Testes               | Vitest (unitários), `npm run agents:eval` (agentes no modelo real)      |
| Processo             | pm2 (`scripts/restart.sh`)                                              |

## 3. Arquitetura: hexagonal + modular

É um monólito modular. Cada módulo é uma fatia de negócio e, dentro dele, o código segue camadas hexagonais (ports & adapters):

```
src/modules/<modulo>/
├── index.ts            # única porta de entrada para outros módulos
├── <modulo>.module.ts  # liga cada port ao adapter
├── domain/             # entidades, enums, tipos, ports (classes abstratas)
├── application/        # casos de uso, DTOs, workflows
├── infrastructure/     # adapters: TypeORM, BullMQ, Baileys, scripts
└── presentation/       # entrada HTTP: controllers, schemas, guards
```

- As dependências apontam para dentro: `presentation → application → domain`, e `infrastructure` implementa os ports.
- Um módulo só usa outro pelo `index.ts` dele, chamando um caso de uso exportado.
- Regras completas: `.claude/rules/00-architecture.md` a `08-observability.md`.

### Módulos

| Módulo          | Responsabilidade                                                                              |
| --------------- | --------------------------------------------------------------------------------------------- |
| `whatsapp`      | Conexão Baileys, recebe e envia mensagens, arquivos e imagens; comandos de tela do dono       |
| `contacts`      | Salva automaticamente quem entra em contato (telefone único, nome, primeiro e último contato) |
| `conversations` | Histórico da conversa, plano em discussão, chama o James e os especialistas                   |
| `tasks`         | Cria a task (`POST /tasks` ou plano aprovado) e coloca na fila                                |
| `orchestration` | Processa a fila, roda o workflow LangGraph e avisa o andamento                                |
| `agents`        | Definição e prompt de cada agente, busca acadêmica                                            |
| `knowledge`     | Lê os textos de `knowledge/**/*.md` que entram no prompt dos agentes                          |
| `system`        | Reinício pelo pm2 e captura de tela/abertura de apps no KDE                                   |

### Kernel (`src/shared/`)

- `domain` e `infrastructure`: `DomainException`, `BaseEntity`, `BaseRepository`, `createEnvironment`, transações.
- `observability`: logs em uma linha com contexto de correlação (`CorrelationContext`).
- `agent-kit`: base de todos os agentes.
  - Abstrações: `BaseAgent`, `BaseWorkflow`, `createAgentNode`.
  - Runtimes: `ClaudeAgentSdkRuntime` e `CodexLocalRuntime`.
  - Hooks de segurança.
  - Telemetria de cada execução, nas tabelas `agent_executions` e `agent_execution_events`.

## 4. Fluxo de uma mensagem

```
WhatsApp (Baileys)
  ├─ salva o contato (contacts)
  ├─ comando de tela do dono? → KdeDesktopAdapter → manda o print
  └─ HandleConversationMessageUseCase → James (Conversational)
        reply          → responde
        propose_plan   → manda o plano formatado e espera aprovação
        discard_plan   → descarta o plano
        consult        → Study Guide ou Masters Advisor responde na hora
        restart        → recompila e reinicia pelo pm2
        execute        → CreateTaskUseCase com o plano aprovado
                             ↓
                     fila BullMQ → TaskExecutionWorkflow (LangGraph)
```

### Workflow da task

```
Supervisor ──(perguntas bloqueantes)──→ fim: perguntas ao solicitante
    │
    ├─ track learning_roadmap → Learning Path Architect → fim
    └─ demais tracks → Developer
                          │
         research / text_delivery sem arquivo alterado → Finalizer → fim
                          │
                          └→ Reviewer ──(reprovado, até 3 rodadas)──→ Developer
                                 │ aprovado
                                 └→ Documentation → Finalizer → fim
```

- **Tracks** (definidos pelo Supervisor): `development` (código), `research` (pesquisa), `text_delivery` (enviar um texto já aprovado), `learning_roadmap` (plano de estudos).
- Avisos de andamento vão ao solicitante depois do Supervisor, do Developer e do Reviewer.
- Depois da resposta final, saem as mensagens a terceiros e os anexos que o Developer devolveu. Enviar a outro número só é permitido a pedido do dono.

## 5. Os agentes

Cada agente é uma pasta em `src/modules/agents/<nome>/` com três arquivos:

- `*.definition.ts`: prompt, ferramentas, MCPs, modelo, conhecimento e skills.
- `*.agent.ts`: a classe sobre `BaseAgent`.
- `*.types.ts`: entrada e saída.

**Modelo:** os agentes marcados como _econômico_ usam `AGENT_ECONOMY_MODEL` (padrão `haiku`). O Finalizer usa `AGENT_FINALIZER_MODEL` (padrão `sonnet`). Os demais usam o `ANTHROPIC_MODEL`.

### James (Conversational)

- **Papel:** a cara do sistema. Conversa em tom informal e com gíria leve, lê o histórico e decide uma das 6 ações (seção 4). Nada é executado sem um plano aprovado. O plano vai em blocos: resumo, passos numerados e perguntas.
- **Modelo:** econômico. **Ferramentas:** só leitura. **Saída:** `ConversationDecisionSchema`.
- **Quando roda:** a cada mensagem recebida.

### Supervisor

- **Papel:** transforma o pedido aprovado num plano de execução com resumo, passos e track. Confere no workspace se os arquivos citados existem. Quando falta algo que não dá para assumir, devolve perguntas bloqueantes e a task para. Em tarefas de código, aponta as regras de `.claude/rules` que valem.
- **Modelo:** principal. **Ferramentas:** só leitura. **Saída:** `ExecutionPlanSchema`.

### Developer

- **Papel:** executa o plano. Tem três perfis, escolhidos pelo track:

| Perfil                   | Track           | Modelo    | Ferramentas                                                    | Turnos |
| ------------------------ | --------------- | --------- | -------------------------------------------------------------- | ------ |
| `DeveloperDefinition`    | `development`   | principal | leitura, escrita, Bash; Context7, Forgejo e Postgres (leitura) | 60     |
| `ResearchDefinition`     | `research`      | econômico | WebSearch, WebFetch, Context7                                  | 12     |
| `TextDeliveryDefinition` | `text_delivery` | econômico | nenhuma                                                        | 1      |

- **Skills (código):** `test-driven-development`, `systematic-debugging`, `code-simplification`, `api-and-interface-design`.
- **Conhecimento:** regras globais e de engenharia (arquitetura limpa, SOLID, testes, confiabilidade, documentação de bibliotecas).
- **Saída:** relatório com arquivos alterados e, quando pedidos, `attachments` (arquivos a enviar) e `messages` (texto a outro número).

### Reviewer

- **Papel:** revisa o que o Developer mudou e aprova ou devolve com os problemas, em até 3 rodadas. Começa por `git diff`, `git status` e `git log`, os únicos comandos git permitidos, todos só de leitura.
- **Modelo:** principal. **Ferramentas:** só leitura; Context7, Forgejo e Postgres (leitura).
- **Skill:** `owasp-security`. **Conhecimento:** o mesmo do Developer, mais `skills/code-review`. **Saída:** `ReviewVerdictSchema`.

### Documentation

- **Papel:** atualiza a documentação depois que a revisão aprova.
- **Modelo:** principal. **Ferramentas:** leitura e escrita; Context7. **Saída:** `DocumentationReportSchema`.

### Finalizer

- **Papel:** escreve a resposta final em tom de conversa, a partir dos relatórios. Sem ferramentas e com um único turno.
- **Modelo:** `AGENT_FINALIZER_MODEL`.

### Learning Path Architect

- **Papel:** monta roadmaps e planos de estudo com referências do arXiv, do OpenAlex/Crossref e do Context7. Registra metas, marcos, estudos, materiais, tarefas e a nota do roadmap no tbfernandes, sem excluir nada. Escreve ele mesmo a resposta final.
- **Modelo:** principal. **Ferramentas:** WebSearch, WebFetch; tbfernandes (escrita), arXiv, busca acadêmica, Context7.

### Study Guide (especialista)

- **Papel:** tira dúvidas sobre engenharia de agentes na hora, sem task. Lê e avança, a pedido, o progresso da meta "Trilha de Engenharia de Agentes" no tbfernandes.
- **Modelo:** econômico. **Fica preso a:** `library/agent-engineering` e aos sites da Anthropic, da LangChain e do Hugging Face. **MCPs:** tbfernandes (progresso), Context7, busca acadêmica.

### Masters Advisor (especialista)

- **Papel:** responde sobre o mestrado PPGCC-CM da UTFPR (edital, prazos, documentos) e confere referências: DOI, ano, autores e retratação.
- **Modelo:** econômico. **Fica preso a:** `library/masters` e aos sites da UTFPR. **MCPs:** arXiv (busca), busca acadêmica.
- Ao responder, diz onde procurou e trata "não encontrei" como "não encontrei nessas bases", não como prova de que não existe.

## 6. O que entra no prompt de cada agente

| Fonte                 | Pasta                                                           | Como entra                                                                                                                  |
| --------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Instruções do agente  | `*.definition.ts`                                               | Sempre                                                                                                                      |
| Conhecimento          | `knowledge/global`, `knowledge/engineering`, `knowledge/skills` | Texto inteiro, a cada execução, só os ids declarados em `knowledge`                                                         |
| Skills                | `capabilities/skills`                                           | Abertas sob demanda pela ferramenta `Skill`, só as declaradas em `skills`; versão e hash em `capabilities/skills.lock.json` |
| Biblioteca            | `library/agent-engineering`, `library/masters`                  | Lida pelos especialistas com Read/Grep (`npm run library:sync`)                                                             |
| Regras do repositório | `.claude/rules`, `.claude/skills`                               | Indicadas pelo Supervisor em tarefas de código                                                                              |

Se duas fontes entrarem em conflito, vale esta ordem: segurança, depois instruções do agente, depois convenções do projeto, depois o resto. Todo agente recebe `global/security` e `global/grounding`, que trazem as regras contra inventar informação.

## 7. Integrações (MCP)

| Integração                     | Uso                                                    | Estado                                 |
| ------------------------------ | ------------------------------------------------------ | -------------------------------------- |
| tbfernandes                    | Metas e estudos                                        | Ativo                                  |
| arXiv                          | Artigos                                                | Ativo                                  |
| Context7                       | Documentação de bibliotecas                            | Ativo                                  |
| OpenAlex e Crossref            | Busca acadêmica e DOI (ferramenta do próprio processo) | Ativo                                  |
| Forgejo (`git.exemplo.com.br`) | Repositórios, só leitura                               | Desligado até ter binário e token      |
| Postgres                       | Consultas, só leitura                                  | Desligado até ter usuário só de SELECT |

O agente só usa as ferramentas que declara; as outras são negadas por `undeclared-mcp-tool.hook.ts`. Detalhes em `docs/mcp-integrations.md`.

## 8. Segurança

| Proteção             | Onde                                 | O que faz                                                                                    |
| -------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------- |
| Comandos destrutivos | `destructive-command.hook.ts`        | Nega `git push`, `reset --hard`, `sudo`, `DROP TABLE`, `rm -r` fora da pasta etc.            |
| Arquivos de segredo  | `secret-file.hook.ts`                | Nega `.env`, `~/.ssh`, `~/.aws`, chaves e credenciais em todas as ferramentas                |
| MCP não declarado    | `undeclared-mcp-tool.hook.ts`        | Nega ferramenta MCP que o agente não declarou                                                |
| Envio a terceiros    | `WhatsAppRecipientAuthorizerService` | Só o dono (`WHATSAPP_OWNER_PHONE`) manda para outro número; números protegidos são recusados |
| Arquivos enviados    | `WHATSAPP_DOCUMENT_ALLOWED_DIRS`     | Só arquivos dessas pastas, checados com realpath                                             |
| Tela do computador   | `desktop-command.parser.ts`          | Só o dono                                                                                    |
| Especialistas        | `confinedTo`                         | Presos à própria pasta da biblioteca, mesmo com acesso total                                 |

Os hooks valem mesmo com `AGENT_FULL_ACCESS=true`, mas comparam padrões de texto e não isolam o processo como um sandbox.

> **Atenção:** a checagem de remetentes autorizados (`WHATSAPP_ALLOWED_PHONES`) está desligada em `receive-whatsapp-message.use-case.ts`. Enquanto isso, qualquer pessoa que escrever ao James é atendida.

## 9. Conta e motor

- O backend seleciona a conta e o modelo por etapa em routeAccount. A conta profissional exige projeto profissional com account=work, slug em AGENT_WORK_PROJECTS, etapa técnica autorizada e aprovação válida. A seleção fica registrada em agent_executions.metadata. Consulte [a política operacional](arquitetura-operacional.md).
- **Sem cota:** quando a cota do Claude acaba, a execução passa para o runtime Codex local, com as mesmas proteções.

## 10. Observabilidade

- **Logs:** uma linha por evento, com `requestId`, `taskId` e `executionId` automáticos. O vocabulário dos eventos fica em `LogEventEnum`.
- **Telemetria de cada execução de agente:**
  - O que é gravado: modelo, custo estimado, tokens, duração, ferramentas usadas e falhas.
  - Onde: tabelas `agent_executions` e `agent_execution_events`.
- **Nunca são gravados:** prompts, respostas, conteúdo de mensagens e credenciais.

## 11. Comandos

| Comando                                       | Para quê                                        |
| --------------------------------------------- | ----------------------------------------------- |
| `docker compose up -d`                        | Sobe Postgres e Redis                           |
| `npm run start:dev`                           | Desenvolvimento                                 |
| `./scripts/restart.sh`                        | Compila, reinicia no pm2 e confirma (`OK`/`FALHA`) |
| `./scripts/restart-test-instance.sh`          | Instância de teste do restart, porta 3100 (README) |
| `npm test` / `npm run lint` / `npm run build` | Verificações                                    |
| `npm run skills:check`                        | Confere as skills contra o lock                 |
| `npm run agents:eval`                         | Avalia os agentes no modelo real (gasta tokens) |
| `npm run library:sync`                        | Baixa de novo a biblioteca dos especialistas    |

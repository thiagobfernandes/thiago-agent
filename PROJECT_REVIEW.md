# Review técnico: agentes, skills e rules do thiago-agent

Data: 19/12/2026. Escopo: código, rules, skills e configuração local. Nenhum código, configuração, skill ou rule foi alterado.

**Como ler.** _Problema_ é algo que existe hoje no código. _Oportunidade_ é evolução futura. Cada problema indica como foi confirmado:

- **medido**: executei e observei;
- **código**: li no arquivo citado;
- **inferido**: consequência do código que não reproduzi.

## 1. Resumo

A base é boa: agentes declarativos, saída validada por schema, camadas respeitadas, telemetria por execução e 169 testes passando. **O que precisa de atenção é a segurança em volta dos agentes, não a orquestração.** Três problemas se somam:

1. A checagem de remetentes do WhatsApp está **comentada** (P1).
2. Os agentes rodam com `AGENT_FULL_ACCESS=true` e acesso a `/`, e nesse modo a lista de ferramentas permitidas não restringe MCP nem Bash (P2).
3. Agentes com MCP também herdam os conectores da conta claude.ai (P3).

Com o app no ar, qualquer pessoa que mandar mensagem para o número conversa com um agente que lê o disco, pode aprovar o próprio plano e executá-lo. **Recomendo não subir o app antes de corrigir P1.** Na hora da análise ele não estava rodando.

## 2. MCPs: o que está conectado, e onde

São dois ambientes separados. Instalar um MCP no Claude Code **não** o declara para os agentes da plataforma.

| MCP                              | Claude Code (seu terminal)                  | Agentes da plataforma (James e cia.)                    |
| -------------------------------- | ------------------------------------------- | ------------------------------------------------------- |
| **Playwright**                   | **Não instalado**                           | **Não conectado** (nenhuma referência no código)        |
| Context7                         | Sim, conector claude.ai                     | Sim: Developer, Reviewer, Learning Path Architect       |
| arXiv                            | Sim                                         | Sim: Learning Path Architect                            |
| tbfernandes                      | Sim                                         | Sim: Learning Path Architect                            |
| GitBook, Excalidraw, Claude Docs | Sim, conectores claude.ai                   | Não declarados, mas **vazam** para agentes com MCP (P3) |
| Gmail, Drive, Calendar           | Listados como conectados                    | Aparecem, mas pedem login (`needs-auth`)                |
| Vercel, ai-memory                | Sim                                         | Não                                                     |
| AWS                              | Conecta, mas a sessão expirou (`aws login`) | Não                                                     |
| Paperguide, TubeAlfred           | Pendentes de login                          | Não utilizáveis                                         |

Conversational, Supervisor, Documentation e Finalizer não declaram MCP. O Claude in Chrome, disponível no terminal, usa o seu navegador com os seus logins e não substitui o Playwright para agentes autônomos.

## 3. Arquitetura atual

```mermaid
flowchart TD
  WA[WhatsApp / Baileys] --> CONV[Conversational - James]
  CONV -->|responde, propõe, descarta| WA
  CONV -->|restart| SYS[scripts/restart.sh]
  CONV -->|plano aprovado| TASK[(tasks + BullMQ)]
  API[POST /tasks] --> TASK
  TASK --> SUP[Supervisor]
  SUP -->|perguntas| NOTIF[Notificação]
  SUP -->|development| DEV[Developer]
  SUP -->|learning_roadmap| LPA[Learning Path Architect]
  DEV --> REV[Reviewer]
  REV -->|pendências, até 3 revisões| DEV
  REV --> DOC[Documentation]
  DOC --> FIN[Finalizer]
  FIN --> NOTIF
  LPA --> NOTIF
  NOTIF --> WA
```

O desenho combina dois padrões descritos pela Anthropic: _routing_ (campo `track`) e _evaluator-optimizer_ (Developer e Reviewer) [1]. Um grafo explícito é adequado aqui: o fluxo é conhecido e fica testável.

| Aspecto      | Como funciona hoje                                                          |
| ------------ | --------------------------------------------------------------------------- |
| Contexto     | Estado tipado do LangGraph. Cada agente recebe só o que precisa, em texto   |
| Memória      | Últimas 20 mensagens da conversa no Postgres. Não há memória de longo prazo |
| Validação    | Schema Zod na saída, build e testes pedidos por prompt                      |
| Erros        | Task vira `FAILED`, e o solicitante recebe um aviso genérico                |
| Concorrência | Uma task por vez, pois todas usam o mesmo workspace                         |

## 4. Pontos fortes

- **`agent-kit` bem isolado.** Um agente novo são 3 arquivos, e o SDK só é importado na infraestrutura.
- **Um schema, três usos.** O Zod gera o JSON Schema, valida a resposta e dá o tipo TypeScript.
- **Aprovação protegida no domínio.** `ConversationEntity.approvePlan()` recusa executar sem plano em discussão, mesmo que o modelo erre.
- **Envio a terceiros verificado em código**, não só no prompt. Só o dono pode, e os caminhos de arquivo são resolvidos com `realpath`.
- **Laço com limite** (`MAX_REVIEW_ROUNDS = 3`).
- **Telemetria útil e sem conteúdo sensível**: custo, tokens, turnos e nomes de ferramentas.
- **Rules específicas**, com o porquê e com referências a código real.

## 5. Problemas encontrados

### Críticos

**P1. Qualquer número pode usar o James** (código)
`receive-whatsapp-message.use-case.ts:28-31` tem o bloco `isAllowedSender` comentado. `WHATSAPP_ALLOWED_PHONES` está preenchida, mas não é consultada. Um desconhecido pode conversar, aprovar um plano e pedir `restart`. A rule 06 e o `.env.example` exigem a allowlist quando há acesso total. Nenhum teste cobre a rejeição, por isso a suíte passa.
_Correção:_ reativar o bloco e testar remetente fora da lista e remetente sem número resolvido.

**P2. Com acesso total, `allowedTools` não limita os agentes** (medido)
A documentação do SDK diz que `allowed_tools` não restringe o modo `bypassPermissions` [2]. Abri uma sessão com as opções do runtime e listei as ferramentas:

- O Learning Path Architect declara 23 ferramentas do tbfernandes e **recebe 33**, incluindo `delete_task`, `delete_note` e `delete_finance_entries`.
- O Reviewer recebe `Bash` sem limite de comando. O "não altere arquivos" dele é só uma instrução de prompt.

`tools` restringe as ferramentas nativas, mas não as de MCP. O comentário em `claude-agent-sdk.runtime.ts:241` admite parte disso, mas a rule 06 e os testes `*.definition.spec.ts` dão a entender que a restrição vale.
_Correção:_ não usar `bypassPermissions` como padrão. Onde for indispensável, enviar `disallowedTools`, que continua valendo nesse modo. Na medição, isso removeu as três ferramentas de exclusão.

**P3. Conectores pessoais vazam para os agentes** (medido)
`settingSources: []` não desliga os conectores da conta claude.ai. Com a configuração do Reviewer, a sessão recebeu Context7 e também Claude Docs (8 ferramentas), Excalidraw (2) e **GitBook (231, várias de escrita)**. Se Gmail, Drive ou Calendar forem autenticados nesse login, a tendência é que entrem do mesmo jeito. Isso também custa: um turno trivial saiu por US$ 0,0111, contra US$ 0,0016 sem os conectores (Haiku, uma amostra). Nas sessões sem MCP declarado, os conectores não apareceram.
_Correção:_ `strictMcpConfig: true` em `buildOptions`. Na medição, restou só o servidor declarado.

### Altos

**P4. Não há Git no projeto nem no `agent-workspace`** (medido)
Agentes que alteram código não têm diff, histórico nem reversão. O Reviewer depende da lista de arquivos que o próprio Developer informou, então uma mudança omitida passa despercebida.

**P5. Task pode ficar presa em `RUNNING`** (inferido)
Se o processo cair durante uma task, o BullMQ devolve o job à fila [3]. Na nova tentativa, `start()` só aceita `QUEUED` e lança conflito **fora** do `try` de `ExecuteTaskUseCase`. A task não vira `FAILED` e o solicitante não é avisado. O `restart` pelo WhatsApp pode causar isso, porque não verifica se há task em andamento. Da mesma forma, uma falha ao enfileirar depois do commit deixa a task em `QUEUED`.

**P6. Sem limite de custo nem de tempo** (código)
Só existe `maxTurns`. No pior caso, uma task faz 3 ciclos de Developer (60 turnos cada) e Reviewer (25 cada). O SDK oferece `maxBudgetUsd` e `abortController`, hoje não usados. Uma execução travada bloqueia a fila inteira.

**P7. Conversa sobre projeto de trabalho usa a conta pessoal** (código)
A escolha de conta acontece em `ExecuteTaskUseCase`. O Conversational é chamado sem `account`, então mensagens que citam Orbita, Nimbus ou Acme passam antes pela conta pessoal.

### Médios

**P8. Developer acumula papéis** (código). Cerca de metade do prompt trata de anexos e mensagens de WhatsApp. "Mande oi para fulano" percorre cinco agentes, sem código para revisar ou documentar.

**P9. Falha de MCP é silenciosa** (código). A mensagem `init` do SDK informa o status de cada servidor, mas o runtime só aproveita sessão e modelo. Se o Context7 cair, nada é registrado.

**P10. As rules não chegam automaticamente aos agentes** (código). Com `settingSources: []`, o SDK não carrega `CLAUDE.md`, rules nem skills [4]. Os prompts mandam seguir `.claude/rules`, mas o `agent-workspace` nem tem essa pasta. Quando a tarefa é em outro repositório, depende de o agente procurar.

**P11. Documentação desatualizada** (código)

- O `CLAUDE.md` diz que existe "somente a base", mas os módulos estão prontos. A lista inicial de agentes omite o Learning Path Architect.
- Rules 00, 02 e 06 citam WhatsApp Cloud API e `X-Hub-Signature-256`, mas o projeto usa Baileys.
- A maior parte do README é o modelo padrão do NestJS.

**P12. Cobertura desigual** (medido). Há 10 arquivos de teste em `whatsapp` e nenhum em `tasks`, dono da máquina de estados. Nenhum teste avalia a qualidade das respostas dos agentes.

### Baixos

- `npm run format` falha porque `test/` está vazia.
- `uvx arxiv-mcp-server` roda sem versão fixada, então o código executado pode mudar sem aviso.
- O `MemorySaver` guarda estado só em memória e nunca é limpo: não permite retomar e cresce com o uso.
- Caminhos absolutos e um telefone estão fixos no código (`whatsapp-environment.schema.ts`, `developer.definition.ts`).
- Roadmaps são gravados com `reviewApproved: false`, embora não passem por revisão.

## 6. Análise dos agentes

| Agente                      | Avaliação                                                                                          | Sugestão                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Conversational**          | Papel claro, mas concentra tom, plano, restart e envios. Lê qualquer arquivo do disco              | Restringir a leitura para quem não é o dono e passar `account`                                          |
| **Supervisor**              | É planejador e roteador, não supervisiona a execução. Parte do trabalho repete o plano já aprovado | Manter. Dar a ele mais rotas                                                                            |
| **Developer**               | Sobrecarregado (P8). Cada correção começa uma sessão nova, sem o raciocínio anterior               | Tirar os envios. Avaliar retomar a sessão (`sessionId` já existe no contexto)                           |
| **Reviewer**                | Boa separação, mas sem diff e com `Bash` livre                                                     | Receber o diff do Git. Ferramentas de leitura de verdade                                                |
| **Documentation**           | O limite "só `.md`" está apenas no prompt. Roda mesmo sem mudança de código                        | Pular quando `changedFiles` vier vazio                                                                  |
| **Finalizer**               | Simples, sem ferramentas                                                                           | Manter. É candidato a um modelo mais barato                                                             |
| **Learning Path Architect** | Especialização justificada e rota própria                                                          | Corrigir o acesso (P2). Há uma cópia quase igual do prompt em `.claude/agents/`; definir qual é a fonte |

Todos usam o mesmo modelo, `claude-opus-5-5`. O campo `model` já existe por agente. Vale testar um menor no Finalizer, comparando a qualidade antes de trocar.

## 7. Skills

Há 4 skills próprias (`new-agent`, `new-module`, `new-use-case`, `new-workflow`) e 6 do NestJS. São objetivas, com passos e modelos. As do NestJS estão em `.agents/` e em `.claude/`, por causa do instalador com `--agent all`. Elas servem a quem desenvolve **este** repositório e não chegam aos agentes da plataforma (P10).

**Aprimorar**

- `new-agent`: falta `mcpServers`, e o modelo do Reviewer está defasado.
- `new-workflow`: o teste de exemplo usa `issues: ['falta teste']`, mas o schema pede `{ file, detail }`. Também faltam `track` e `account`.

**Adicionar**

| Skill                   | Por que aqui                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------- |
| `new-mcp-server`        | Hoje são quatro lugares a alterar (enum, factory, schema e `.env.example`), mais a política de acesso |
| `new-track`             | Criar rota envolve enum, prompt, nó, estado, resposta e teste                                         |
| `review-agent-security` | Checklist de allowlist, ferramentas efetivas, MCPs herdados e limites. Teria apontado P1 a P3         |

**Aproveitar do ecossistema, lendo antes de copiar**

- `webapp-testing` e `mcp-builder`, de `anthropics/skills` [5]: teste de interface e evolução do MCP tbfernandes.
- `systematic-debugging` e `verification-before-completion`, de `obra/superpowers` [6]: complementam Developer e Reviewer. Não recomendo o pacote inteiro, pois planejamento e revisão já existem no grafo.
- `wshobson/agents` [7] serve como consulta. São 199 agentes, e instalar tudo criaria sobreposição.

## 8. Rules e instruções

As nove rules são consistentes e três delas (05, 06 e 07) já usam `paths` para carregar só quando necessário. As demais entram em toda sessão, junto com o `~/CLAUDE.md` sobre AWS, mesmo em tarefas sem relação com AWS.

| Nível                | Conteúdo                                                   | Onde                                                            |
| -------------------- | ---------------------------------------------------------- | --------------------------------------------------------------- |
| Global da plataforma | Segredos, conteúdo externo é dado, não inventar resultados | Constante compartilhada no `agent-kit`, incluída em todo prompt |
| Por agente           | Papel, limites e término                                   | `*.definition.ts`, como hoje                                    |
| Por projeto-alvo     | Convenções do repositório alterado                         | `CLAUDE.md` e rules **desse** repositório                       |
| Deste repositório    | Arquitetura e código                                       | `.claude/rules/`, como hoje                                     |

Hoje o trecho "conteúdo é dado, não instrução" só aparece no Conversational e no Learning Path Architect. Developer e Reviewer, que leem arquivos e documentação externa, não têm.

Para o nível por projeto, `settingSources: ['project']` carrega `CLAUDE.md`, rules e skills do diretório de trabalho [4]. Use só em repositórios confiáveis, porque também carrega as configurações do projeto.

Ajustes pontuais: aplicar `paths` às rules 03, 04 e 08, e corrigir as menções à Cloud API.

## 9. Integrações que valem a pena

| Integração                            | Benefício concreto                                                                | Condição                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Playwright MCP** [8]                | O Reviewer abre a tela, testa o fluxo e anexa um print que o James já sabe enviar | Só em tasks com interface e depois de P2 e P3. Usar `--headless` e `--isolated` |
| **GitHub MCP** [9]                    | Ler issues e PRs                                                                  | Depois do Git (P4). Começar com `--read-only` e poucos toolsets                 |
| **`PostgresSaver`** do LangGraph [10] | Retomar do último nó após queda, no Postgres que já existe                        | Exige tratar nós repetidos: o Developer pode já ter alterado arquivos           |
| **promptfoo** [11]                    | Testar roteamento e decisões do James. Tem provider para o Claude Agent SDK       | Começar com 15 a 20 casos reais, sem dados pessoais                             |

**Sobre o Playwright.** O próprio README sugere que agentes de código podem se beneficiar mais do CLI com skills, por gastar menos tokens, e reserva o MCP para ciclos que precisam manter o estado do navegador. Ele também avisa que as listas de origens permitidas não são uma fronteira de segurança [8]. Para esta plataforma, prefiro o MCP: ele encaixa no `AgentMcpServerEnum` e permite tirar o `Bash` do Reviewer mais adiante.

**Não recomendo agora:** trocar o LangGraph por outro orquestrador, memória vetorial (o histórico atual ainda não mostrou esse limite), execução paralela de tasks antes de isolar workspaces, e GitBook na plataforma, que exige login interativo.

## 10. Recomendações priorizadas

| #   | Ação                                                                                              | Resolve      | Impacto | Esforço |
| --- | ------------------------------------------------------------------------------------------------- | ------------ | ------- | ------- |
| 1   | Reativar a allowlist e testar a rejeição                                                          | P1           | Crítico | Baixo   |
| 2   | `strictMcpConfig: true` no runtime                                                                | P3           | Crítico | Baixo   |
| 3   | Bloquear ferramentas com `disallowedTools`                                                        | P2           | Crítico | Baixo   |
| 4   | Iniciar Git aqui e nos workspaces, conferindo antes que `.env` e `.whatsapp-auth` estão ignorados | P4           | Alto    | Baixo   |
| 5   | Desligar `AGENT_FULL_ACCESS` por padrão e liberar pastas por task                                 | P2           | Alto    | Médio   |
| 6   | Recuperar tasks órfãs na subida e recusar `restart` com task ativa                                | P5           | Alto    | Médio   |
| 7   | `maxBudgetUsd` e tempo máximo por agente                                                          | P6           | Alto    | Baixo   |
| 8   | Passar `account` ao Conversational                                                                | P7           | Alto    | Baixo   |
| 9   | Registrar status dos MCPs na telemetria                                                           | P9           | Médio   | Baixo   |
| 10  | Entregar ao Reviewer o diff real do Git                                                           | P4           | Alto    | Médio   |
| 11  | Criar a rota `messaging` e enxugar o Developer                                                    | P8           | Médio   | Médio   |
| 12  | Atualizar `CLAUDE.md`, README, rules e skills                                                     | P11          | Médio   | Baixo   |
| 13  | Testes de `tasks` e avaliações de prompt                                                          | P12          | Médio   | Médio   |
| 14  | Playwright no Reviewer                                                                            | Oportunidade | Médio   | Médio   |
| 15  | Checkpointer no Postgres                                                                          | Oportunidade | Médio   | Alto    |

**Ordem:** 1 a 3 antes de subir o app; 4 a 8 em seguida; o restante conforme a necessidade.

## 11. Arquitetura evoluída

Mantém módulos, `agent-kit`, LangGraph, BullMQ e os agentes atuais. As mudanças são uma barreira na entrada, uma política de ferramentas aplicada em código e rotas mais curtas.

```mermaid
flowchart TD
  WA[WhatsApp] --> GATE{Remetente autorizado?}
  GATE -->|não| DROP[Ignora e registra]
  GATE -->|sim| CONV[Conversational]
  CONV --> TASK[(tasks + BullMQ)]
  API[API] --> TASK
  TASK --> SUP[Supervisor: plano e rota]
  SUP -->|development| DEV[Developer]
  DEV --> DIFF[Diff real do Git]
  DIFF --> REV[Reviewer]
  REV -->|pendências| DEV
  REV -->|houve mudança| DOC[Documentation]
  REV -->|sem mudança| FIN[Finalizer]
  DOC --> FIN
  SUP -->|learning_roadmap| LPA[Learning Path Architect]
  SUP -->|messaging| MSG[Messenger: envios]
  POL[Política de ferramentas, MCP e orçamento] -.-> DEV
  POL -.-> REV
  POL -.-> LPA
  POL -.-> MSG
  PW[Playwright MCP] -.->|só interface| REV
```

1. **Política única no runtime.** A definição do agente continua dizendo o que ele pode usar. O runtime traduz isso em `tools`, `disallowedTools`, `strictMcpConfig` e orçamento. Um teste compara as ferramentas **efetivas** da sessão com as declaradas, o que teria revelado P2 e P3.
2. **Rotas como extensão.** Cada `track` tem seu caminho e devolve um resultado comum (`finalMessage`, `attachments`, `messages`). Assim, uma rota nova não altera as outras.
3. **Workspace por task.** Com Git, cada task pode usar um _worktree_ próprio. Isso dá diff e reversão, e abre caminho para concorrência maior que 1.
4. **Prompt em camadas.** Regras globais da plataforma, papel do agente e convenções do projeto-alvo.

## 12. Limites desta análise

- Não executei uma task completa nem troquei mensagens reais pelo WhatsApp.
- As medições de ferramentas usaram sessões mínimas do SDK, com opções copiadas do runtime, fora do app. Os custos são de uma única amostra.
- P5 vem da leitura do código e da documentação do BullMQ; não simulei a queda.
- Build e lint não foram refeitos por completo: rodei a checagem de tipos, o lint em `src/` e os testes, todos sem erro.

## 13. Referências

1. Anthropic, _Building effective agents_: https://www.anthropic.com/engineering/building-effective-agents
2. Claude Agent SDK, permissões: https://code.claude.com/docs/en/agent-sdk/permissions
3. BullMQ, _stalled jobs_: https://docs.bullmq.io/guide/workers/stalled-jobs
4. Claude Agent SDK, `settingSources`, rules e skills: https://code.claude.com/docs/en/agent-sdk/claude-code-features
5. Skills da Anthropic: https://github.com/anthropics/skills (padrão aberto: https://agentskills.io)
6. Superpowers: https://github.com/obra/superpowers
7. Catálogo de agentes e skills: https://github.com/wshobson/agents
8. Playwright MCP: https://github.com/microsoft/playwright-mcp
9. GitHub MCP Server: https://github.com/github/github-mcp-server
10. LangGraph.js, persistência: https://docs.langchain.com/oss/javascript/langgraph/persistence e `PostgresSaver`: https://www.npmjs.com/package/@langchain/langgraph-checkpoint-postgres
11. promptfoo, provider do Claude Agent SDK: https://www.promptfoo.dev/docs/providers/claude-agent-sdk/

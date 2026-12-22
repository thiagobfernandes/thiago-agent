# Skills dos agentes

Roteiros especializados que os agentes da plataforma abrem **só quando precisam**. A pasta é um plugin local do Claude Agent SDK: o agente vê o nome e a descrição das skills que declarou e carrega o texto pela ferramenta `Skill`.

## Onde fica cada coisa

| Lugar | O que é | Quando entra no contexto |
|---|---|---|
| `src/modules/agents/<nome>/<nome>.definition.ts` | Identidade, limites, ferramentas e a lista `skills` do agente | Sempre |
| `knowledge/` | Textos curtos que o agente usa em toda execução | Sempre |
| `capabilities/skills/` | Métodos que só algumas tarefas pedem | Sob demanda |
| `library/` | Fontes que os especialistas pesquisam | Sob demanda |
| `.claude/skills/` | Roteiros locais do projeto, também usados pelo Claude Code de quem desenvolve o NOUS. Em tarefas de código, o Supervisor indica o caminho do SKILL.md no passo técnico | Developer e Reviewer consultam com Read os roteiros indicados para o passo; o runtime não os carrega como skill |
| `.agents/skills/` | Skills oficiais do NestJS (`npx @nestjs/skills add --agent all`) para os agentes de código locais (Codex e outros) de quem desenvolve | Nunca: os agentes da plataforma não as enxergam |

A associação entre agente e skill fica na definição, ao lado das ferramentas e dos MCPs, para que tudo o que um agente pode fazer seja lido num lugar só.

## Quem usa o quê

| Agente | Skills | Medição com o modelo real |
|---|---|---|
| Developer (código) | `test-driven-development`, `systematic-debugging`, `code-simplification`, `api-and-interface-design`, `verification-before-completion`, `receiving-code-review` | A primeira passou a deixar teste de regressão onde antes não havia; as outras não foram medidas (as duas últimas entraram na RM-023) |
| Reviewer | `owasp-security` | Mesmas falhas principais, mais constante nas secundárias |

`documentation-and-adrs` está na biblioteca, mas nenhum agente a declara: o Documentation já acertava sem ela, e ela aumentava o custo.

## Segurança

- O SDK recusa skill não declarada pelo agente, mesmo com `AGENT_FULL_ACCESS=true`. Skill declarada que não existe falha a execução antes de chamar o modelo.
- Skill é texto: `allowed-tools`, hooks, subagentes e MCP dentro dela são proibidos. Não dá permissão a ninguém.
- `skills.lock.json` guarda origem, commit, licença, mudanças e hash de cada uma. `npm run skills:check` (e o `npm test`) falha se o conteúdo mudar sem revisão ou tiver padrão suspeito. A checagem por padrões ajuda, mas não substitui ler a skill.
- A telemetria registra qual skill foi aberta (`TOOL_REQUESTED` com `skillName`).

## Adicionar ou atualizar

1. Leia a skill inteira, com os arquivos de apoio. Recuse se depender de subagentes, rede, instalação ou aprovação no meio da execução, ou adapte.
2. Copie para `skills/<nome>/`, com o `name` igual ao da pasta, e a licença para `licenses/`.
3. Registre no `skills.lock.json`: `origin` com o commit, `version`, `license`, `mode` (`original` ou `adapted`) e `changes`.
4. Rode `npm run skills:check -- --update` para gravar o hash.
5. Inclua o nome em `skills` na definição do agente.
6. Compare antes e depois com `npm run agents:eval` (usa o modelo real e gasta tokens).

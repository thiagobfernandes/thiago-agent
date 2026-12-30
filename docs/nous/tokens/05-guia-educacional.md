# Guia de estudo · Tokens, contexto e roteamento de modelos no NOUS

Para ler com calma depois. Cada seção explica o conceito, mostra onde ele aparece no NOUS e indica a fonte oficial. Os trechos de código marcados como **real** existem no repositório, e os marcados como **proposto** são o desenho das próximas fases.

## 1. O que é um token e como o custo se forma

O modelo não lê caracteres: lê **tokens**, pedaços de texto de cerca de 4 caracteres em inglês (menos em português e em código). Os modelos Claude 4.7 em diante usam um tokenizador que produz uns 30% mais tokens para o mesmo texto.

Uma chamada cobra quatro coisas:

| Tipo | O que é | Opus 5.5 (US$/milhão) |
|---|---|---|
| Input | Texto novo, que não estava no cache | 4,00 |
| Cache write | Texto gravado no cache para reuso (5 min ou 1 h) | 5,00 / 8,00 |
| Cache read | Texto reaproveitado do cache | 0,20 |
| Output | O que o modelo escreve, **inclusive o raciocínio** | 20,00 |

Um agente é um **laço**: o modelo pede uma ferramenta, recebe o resultado e chama o modelo de novo com **tudo o que veio antes** mais o resultado novo. Por isso:

```mermaid
sequenceDiagram
  participant R as Runtime (NOUS)
  participant M as Modelo
  R->>M: turno 1: system + pedido (cache write)
  M-->>R: tool_use: Bash npm test
  R->>M: turno 2: [turno 1 do cache] + 2.000 linhas de saída (cache write)
  M-->>R: tool_use: Read arquivo
  R->>M: turno 3: [turnos 1-2 do cache] + arquivo (cache write)
  Note over R,M: cada turno relê tudo (cache read)<br/>e grava o que é novo (cache write)
```

Uma saída de 2.000 linhas no turno 2 é paga **uma vez** como cache write e **de novo em cada turno seguinte** como cache read. No NOUS, em dezembro, o Developer releu em média 1,02 milhão de tokens de cache por execução (`00-diagnostico.md` §2.3).

**Como medir no NOUS (real).** O runtime soma o `modelUsage` que o SDK devolve no fim de cada execução (`claude-agent-sdk.runtime.ts`, `extractTokenUsage`):

```typescript
// real: soma por modelo, porque uma execução pode usar mais de um (subagente, chamadas internas)
return modelUsages.reduce<AgentTokenUsageType>(
  (tokenUsage, modelUsage) => ({
    inputTokens: tokenUsage.inputTokens + modelUsage.inputTokens,
    outputTokens: tokenUsage.outputTokens + modelUsage.outputTokens,
    cacheReadInputTokens: tokenUsage.cacheReadInputTokens + modelUsage.cacheReadInputTokens,
    cacheCreationInputTokens: tokenUsage.cacheCreationInputTokens + modelUsage.cacheCreationInputTokens,
  }),
  { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
)
```

Para contar antes de enviar existe o endpoint de *token counting* da API. Para comparar versões, o NOUS usa 4 caracteres por token (`agent-context.footprint.ts`): serve para comparar, não para cobrar.

**Assinatura × API.** Com login (Pro ou Max), o custo em dólar é uma estimativa e o limite é a cota da janela. Com chave de API, o dólar é a fatura. Nos dois casos economizar tokens rende: na assinatura, rende mais trabalho antes de bater a cota.

Fontes: [Pricing](https://platform.claude.com/docs/en/about-claude/pricing), [Token counting](https://platform.claude.com/docs/en/build-with-claude/token-counting).

## 2. Hooks: o que são e como interceptar ferramentas

Um **hook** é uma função que o motor do agente chama em pontos fixos do laço. Ela pode olhar, mudar ou recusar o que vai acontecer. É uma regra **programática**: vale sempre, ao contrário de uma instrução no prompt, que o modelo pode ignorar.

Eventos que importam aqui (SDK 0.3.341, `HOOK_EVENTS` em `sdk.d.ts`):

| Evento | Quando | O que pode fazer |
|---|---|---|
| `PreToolUse` | Antes da ferramenta rodar | Recusar (`permissionDecision: 'deny'` + motivo), trocar a entrada (`updatedInput`), acrescentar contexto |
| `PostToolUse` | Depois, antes de o resultado ir ao modelo | **Trocar o resultado** (`updatedToolOutput`, vale para todas as ferramentas), acrescentar contexto |
| `SessionStart` | Início da sessão | Injetar contexto inicial |
| `PreCompact` / `PostCompact` | Antes e depois de compactar a conversa | Orientar o resumo, registrar |
| `Stop` / `SubagentStop` | O agente ou um subagente vai terminar | Bloquear o fim (ex.: falta verificação) |

No Claude Code interativo os hooks são **comandos** configurados no `settings.json` ou num plugin: o processo recebe JSON pela entrada padrão e responde JSON na saída. É assim que o Shunt funciona (`hooks.json` com `matcher: "Read"` chamando um script bash com `jq`). No **Agent SDK** os hooks podem ser **funções TypeScript** no mesmo processo, e é isso que o NOUS usa.

**Exemplo real:** o hook que protege arquivos de segredo (`secret-file.hook.ts`).

```typescript
// real: registrado para Read|Write|Edit|Glob|Grep|Bash; onFailure 'block' = se o hook falhar, a ferramenta não roda
export function buildSecretFileHooks() {
  return [{ matcher: SECRET_FILE_TOOL_NAMES.join('|'), hooks: [denySecretFileAccess], onFailure: 'block' }]
}

const denySecretFileAccess: HookCallback = async (hookInput) => {
  if (hookInput.hook_event_name !== 'PreToolUse') return {}          // {} = não interfere
  if (!isSecretToolInput(hookInput.tool_name, hookInput.tool_input)) return {}
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: SECRET_FILE_DENY_REASON } }
}
```

E o registro no runtime (`buildOptions`, real):

```typescript
hooks: {
  PreToolUse: [...buildUndeclaredMcpToolHooks(allowedTools), ...(this.hasUnrestrictedAccess(definition) ? [] : this.buildProtectionHooks(definition))],
},
```

**Proposto (fase 3):** o mesmo padrão aplicado à economia, com `PostToolUse` para cortar a saída do Bash.

```typescript
// proposto: segurança tem onFailure 'block'; economia é fail-open (onFailure 'continue') e nunca esconde o código de saída
const trimBashOutput: HookCallback = async (hookInput) => {
  if (hookInput.hook_event_name !== 'PostToolUse' || hookInput.tool_name !== AgentToolNameEnum.BASH) return {}
  const commandOutput = extractCommandOutput(hookInput.tool_response)
  if (countLines(commandOutput.text) <= settings.AGENT_TOKEN_BASH_MAX_LINES) return {}
  const fullOutputPath = await saveFullOutput(hookInput.tool_use_id, commandOutput.text)   // storage/tool-outputs/...
  return { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: buildTrimmedOutput(commandOutput, fullOutputPath) } }
}
```

A diferença para o Shunt: ele só **recusa** leituras grandes e manda o agente usar o leitor em lote. Ele não mexe na saída de comandos, que no NOUS é o maior volume.

Fontes: documentação do Claude Code sobre hooks e do Agent SDK sobre hooks (code.claude.com/docs), `sdk.d.ts` da versão instalada.

## 3. Plugins e skills

- **Skill**: uma pasta com `SKILL.md` (nome, descrição e roteiro) e arquivos de apoio. O modelo vê só o nome e a descrição; o texto inteiro entra no contexto quando ele abre a skill. Isso é **progressive disclosure**. No NOUS: `capabilities/skills`, declaradas por agente em `skills: [...]`, com hash conferido em `skills.lock.json`. Em dezembro, o Developer abriu `verification-before-completion` 37 vezes.
- **Plugin**: um pacote do Claude Code com skills, hooks, comandos e MCPs. O Shunt é um plugin. O NOUS não carrega plugins da máquina (`settingSources: []`); o runtime monta as skills como plugin local (`agent-skills.factory.ts`).
- **Knowledge**: o equivalente do NOUS a um texto **sempre** carregado. Use para o que vale em toda execução, e skill para o que só algumas tarefas pedem (regra 06).

## 4. Context Engineering

É decidir **o que** entra na janela de cada chamada, **em que ordem** e **por quanto tempo** fica lá. O objetivo é o menor contexto que ainda dá ao agente tudo o que ele precisa.

| Técnica | O que faz | No NOUS |
|---|---|---|
| Progressive disclosure | Mostra o índice e abre o detalhe sob demanda | Skills; gate de leitura com mapa de símbolos (fase 3) |
| Pruning | Tira o que não serve mais | Corte de saída de comando (fase 3) |
| Deduplication | Não manda duas vezes a mesma coisa | Leitura repetida (fase 3), contrato de transferência (fase 6) |
| Compression | Troca o texto longo por um resumo fiel | Resumo de conversa (`conversation_summaries`, RM-018) |
| Retrieval seletiva | Busca só o fato relevante | Memória do projeto (`memory_facts`), `perfil_ler` por id |
| Isolamento | Cada agente com sua janela e só o necessário | Escopo da conversa (`conversation-scope.builder.ts`), conhecimento por agente |
| Window management | Limitar turnos e compactar antes de estourar | `maxTurns`; compactação (fase 6) |

O que **nunca** pode sumir numa compactação: objetivo, requisitos, decisões, autorizações, impedimentos, evidências, critérios de aceite e restrições (RN-02).

## 5. Context Compression na prática

Há dois jeitos:

1. **Determinístico**: cortar e estruturar sem modelo. Exemplos: começo e fim da saída mais as linhas de erro, ou o resumo de `git diff --stat`. É barato e previsível, e é o primeiro a tentar.
2. **Com modelo**: um modelo barato resume e o caro lê o resumo. Só compensa quando `tokens economizados no caro × preço do caro > tokens do barato × preço do barato`, com folga para a perda de qualidade. O Shunt mede 82% a 94% de economia por leitura, mas o próprio autor avisa: "You can't delegate reasoning." O modelo menor deixou passar um bug de concorrência.

O SDK também compacta a conversa sozinho quando a janela enche (`compact_boundary`); `PreCompact` permite orientar o resumo.

## 6. Prompt Caching

A API guarda o **prefixo** de uma chamada. Se a próxima chamada começar exatamente igual, esse trecho é lido do cache, a 5% do preço do input no Opus 5.5. O cache vale por 5 minutos (escrita a 1,25x) ou por 1 hora (escrita a 2x), e cada leitura renova o prazo.

Regras práticas:

- **O que é estável vem primeiro**: ferramentas, system prompt, `knowledge`, e depois o conteúdo que muda. No NOUS o `AgentContextComposerService` já anexa o conhecimento depois do system prompt.
- **Qualquer byte diferente no começo invalida o resto.** Uma data ou um id no system prompt quebra o cache de todas as execuções.
- O Agent SDK põe os pontos de cache sozinho. O trabalho é manter o prefixo estável e **medir** `cache_read / (cache_read + cache_write + input)` por agente.

Fonte: [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching).

## 7. Model Routing

Escolher, por operação, **quem** executa: um script, um modelo barato, um intermediário ou o mais capaz. No NOUS isso já existe em `model-policy.ts` (RM-021):

```typescript
// real: o modelo é escolhido DEPOIS de conta, aprovação e ferramentas, então nunca afrouxa autorização
if (request.economy && complexity !== 'high') return decide(request.settings.AGENT_ECONOMY_MODEL, Reason.ECONOMY_DEFINITION)
...
if (scope?.complexity === 'high') return decide(settings.ANTHROPIC_MODEL, Reason.PRINCIPAL_BY_COMPLEXITY)
```

**Lição dos dados de dezembro:** a política estava certa, mas a entrada estava errada. A complexidade vinha fixa do tipo de operação (`Development: 'high'`), então o Supervisor e o Reviewer quase nunca desceram ao Sonnet. Roteamento só funciona com um sinal de complexidade real. A fase 2 passa a usar a estimativa do plano aprovado.

```mermaid
flowchart TD
  Q{Precisa de raciocínio?} -->|não: git, status, testes, card| S[Script / backend]
  Q -->|sim| C{Complexidade e risco}
  C -->|baixa: classificar, resumir, ler em massa| E[Econômico: Haiku]
  C -->|média: plano, revisão de rotina| I[Intermediário: Sonnet]
  C -->|alta ou efeito externo profissional| A[Avançado: Opus]
```

Para ser independente de fornecedor, a decisão devolve `{ provider, model, effort, reason }` e o `AgentRuntimePort` escolhe o adapter (Claude e Codex hoje).

## 8. Integrar modelos auxiliares e locais

- **Auxiliar na mesma conta**: rodar o `AGENT_ECONOMY_MODEL` como execução separada, registrada pelo tracker. Assim o custo dele aparece e é **somado** antes de qualquer conclusão de economia.
- **Local (Ollama)**: um adapter novo do `AgentRuntimePort` ou um `ModelProviderPort` só para tarefas sem ferramentas (classificar, resumir). Não transmite dados, mas a qualidade precisa ser medida com o mesmo eval (`agents:eval:james`).
- **Outro provedor (OpenAI, Gemini)**: mesmo port. Transmite código e texto a terceiros, e por isso exige autorização escrita do dono, provedor por provedor (RNF-07).

## 9. Knowledge Distillation

Um modelo grande gera respostas boas, elas viram exemplos, e um modelo menor é treinado para imitá-las. DPO vai além: ensina com pares "preferida × rejeitada". O caso da Spotify (Wrapped Archive) usou exatamente isso: referência de fronteira, conjunto ouro curado, fine-tuning de um modelo menor e depois DPO com avaliação humana. O detalhe e o que serviria no NOUS estão em `04-estudo-destilacao.md`.

## 10. Exercícios para fixar

1. Rode `npm run costs:report` para uma semana e calcule a taxa de cache de cada agente.
2. Leia `secret-file.hook.ts` e o spec dele, e escreva um hook `PreToolUse` que só **registre** leituras acima de 350 linhas, sem recusar.
3. Compare o preço de uma revisão no Opus e no Sonnet com os tokens médios do Reviewer (`00-diagnostico.md` §2.3).
4. Explique por que pôr a data no começo do system prompt deixaria todas as execuções mais caras.

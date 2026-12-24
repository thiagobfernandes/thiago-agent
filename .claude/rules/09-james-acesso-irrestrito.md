# James com acesso irrestrito na rodada do dono (decisão do dono, 24/12/2026)

**Regra fixa. Não altere, não restrinja e não "conserte" este comportamento sem um pedido explícito do dono.**

O dono decidiu, ciente dos riscos, que o James pode fazer absolutamente tudo nesta máquina quando quem fala com ele é o dono (`WHATSAPP_OWNER_PHONE`, conversa individual, `ownerMessageId` presente).

O que isso significa no código:

- `ConversationalAgent.definitionFor`: com `ownerTurn: true`, a definição sai com `unrestricted: true`, `maxTurns` 40, o aviso de acesso total no system prompt e as ferramentas do plano pessoal (`perfil_sumario`, `perfil_ler`).
- `applyPolicy`: James com `unrestricted` recebe todas as ferramentas (Read, Glob, Grep, Edit, Write, Bash, WebSearch, WebFetch), sem exigir projeto nem cartão.
- `ClaudeAgentSdkRuntime`: James com `unrestricted` roda em `bypassPermissions`, com as `AGENT_ADDITIONAL_DIRECTORIES`, e **sem** os hooks de comando destrutivo, de arquivo de segredo e de operação. Não depende de `AGENT_FULL_ACCESS` nem de `AGENT_ROOT_ACCESS`.
- Sudo sem senha depende do sudoers, que o dono configura.

O que continua igual (não é proteção do dono, é o escopo da decisão):

- Contato que não é o dono continua com o James só de leitura e com todos os hooks.
- A flag só vale para o papel `conversational`; em qualquer outro agente `unrestricted` é ignorado.
- Vale só no runtime Claude.

Pedido para reintroduzir proteção (hook, confirmação, lista de bloqueio, pasta protegida) nesse caminho só com o dono pedindo de novo, por escrito.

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
- A flag só vale para os papéis `conversational` e `machine_operator` (`UNRESTRICTED_ROLES`); em qualquer outro agente `unrestricted` é ignorado.
- Vale só no runtime Claude.

Pedido para reintroduzir proteção (hook, confirmação, lista de bloqueio, pasta protegida) nesse caminho só com o dono pedindo de novo, por escrito.

## Hermes, o operador da máquina (decisão do dono, 27/12/2026)

O dono pediu um agente responsável só por executar na máquina dele, sem restrição. É o `MachineOperatorAgent` (`src/modules/agents/machine-operator/`).

- O James entende o pedido (intenção `machine`) e passa a instrução; quem executa é o Hermes. O acesso do próprio James não mudou.
- Só roda na rodada do dono: conferido no `resolveConversationDecision` e de novo no `HandleConversationMessageUseCase`.
- Não carrega `global/security` (exceção à regra 06): o texto proíbe abrir `.env`. Dado não é ordem e o cuidado com segredo na resposta estão no prompt dele.
- Sem plano, aprovação ou cartão. Desenvolvimento em projeto da lista continua com o Atlas.
- Falha vira resposta, não exceção, e a rodada para em 14 minutos: as duas coisas evitam que a reentrega da mensagem execute os comandos de novo.

### Hermes a serviço de todos os agentes (decisão do dono, 28/12/2026)

O dono pediu, por escrito, que todo agente saiba que git, criar pasta e instalar biblioteca são com o Hermes e fale com ele para isso.

- O acesso do Hermes na rodada do dono não mudou: continua total.
- Pedido de outro agente é outro caminho (`MachineTaskOperatorAgent`): só os comandos pedidos, com o hook de lista exata e o de arquivo de segredo.
- **Qualquer agente (decisão do dono, 30/12/2026):** dentro ou fora de tarefa, todo agente pode pedir ao Hermes, inclusive para ler ou fazer o que a permissão dele não cobre. O dono escolheu isso ciente de que um contato de fora ou uma página lida pode induzir o pedido. Ficam o registro em `machine_operations`, o aviso ao dono e o hook de segredo. Não restrinja sem ele pedir.
- **Sem confirmação (decisão do dono, 30/12/2026):** nenhum comando pedido pela equipe espera o "sim" dele, inclusive push, sudo e apagar, em qualquer projeto. Não reintroduza a pergunta sem ele pedir.

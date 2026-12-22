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
3. Nenhum projeto citado e plano pendente de projeto protegido → rodada desse projeto (o "pode seguir" continua no plano). Mensagens fora do assunto nesse momento também vão para a conta de trabalho: é a direção segura (conteúdo pessoal na conta de trabalho, nunca o contrário). **Para revisão.**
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

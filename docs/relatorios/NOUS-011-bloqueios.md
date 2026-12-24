# NOUS-011 — Levantamento dos bloqueios e proposta de permissões

Data: 2026-12-22 · Situação: **parcial, aguardando aprovação do dono item por item**

> **Atualização (NOUS-030).** As NOUS-002, 003, 004, 005, 009, 010 e 029 foram encerradas como substituídas pela nova entrega de áudio, e os cartões delas foram arquivados. Os bloqueios e as propostas deste relatório para essas tarefas não se aplicam mais. A NOUS-006 continua como estava.

## 1. Aviso: levantamento parcial

O motivo de cada bloqueio fica no banco (`project_tasks.blocked_reason`, `project_tasks.result_summary`, `task_activities.summary`) e nos comentários dos cartões do Trello. Nenhuma dessas fontes estava acessível nesta etapa:

- A única leitura MCP existente (`mcp-gateway.service.ts`, ferramentas `tbf_list_tasks` e `tbf_list_sprints`) devolve código, título e status, sem motivo de bloqueio nem comentários, e não estava liberada para este papel.
- Os scripts que leem o Trello ou o banco não foram executados, porque não foram liberados. Pela regra "permissão negada é resposta", não procurei outro caminho para chegar a esses dados.
- Nenhum `.env` foi aberto.

Por isso, **nenhum motivo de bloqueio abaixo foi verificado**. O relatório traz só o que o repositório registra e a lista de permissões que fecharia o levantamento.

**Atenção aos códigos.** Os códigos do arquivo `NOUS-Roadmap-Claude-Code.md` **não são os mesmos registros do banco**. A evidência está no próprio roadmap: a NOUS-011 dele é "Definir o contrato de intenção e a personalidade do James" (linha 323), mas a NOUS-011 desta tarefa é "Mapear o que trava as tarefas bloqueadas". Por isso, os títulos e as dependências do roadmap entram aqui só como **pista** e não identificam a tarefa bloqueada no banco.

## 2. Tarefas bloqueadas

| Código | Título no roadmap (pista, não confirmado no banco) | Status | Motivo do bloqueio | Classificação | Origem da informação |
|---|---|---|---|---|---|
| NOUS-002 | Criar cenários reproduzíveis de conversa e execução (roadmap, linha 167) | Bloqueada (informado no pedido da NOUS-011) | Motivo não verificado: o histórico no banco e no Trello não estava acessível nesta etapa | Motivo não registrado nas fontes lidas | Pedido da NOUS-011; roadmap |
| NOUS-003 | Remover o fallback permissivo para desenvolvimento (roadmap, linha 183) | Bloqueada (informado no pedido) | Motivo não verificado: o histórico no banco e no Trello não estava acessível nesta etapa | Motivo não registrado nas fontes lidas | Pedido da NOUS-011; roadmap |
| NOUS-005 | Tornar a entrada e os efeitos repetíveis com segurança (roadmap, linha 215) | Bloqueada (informado no pedido) | Motivo não verificado: o histórico no banco e no Trello não estava acessível nesta etapa | Motivo não registrado nas fontes lidas | Pedido da NOUS-011; roadmap |
| NOUS-006 | Persistir o vínculo entre conversa, demanda e revisão (roadmap, linha 237) | Bloqueada (informado no pedido) | Motivo não verificado: o histórico no banco e no Trello não estava acessível nesta etapa | Motivo não registrado nas fontes lidas | Pedido da NOUS-011; roadmap |
| NOUS-009 | Validar o plano estruturado e seus critérios de aceite (roadmap, linha 285) | Bloqueada (informado no pedido) | Motivo não verificado: o histórico no banco e no Trello não estava acessível nesta etapa | Motivo não registrado nas fontes lidas | Pedido da NOUS-011; roadmap |

### Dependências declaradas no roadmap (pista, não causa confirmada)

Estas dependências estão escritas no roadmap. Não há registro de que tenham causado algum bloqueio no banco.

| Código | Depende de (roadmap) | Linha |
|---|---|---|
| NOUS-002 | NOUS-001 | 169 |
| NOUS-003 | NOUS-002 | 185 |
| NOUS-005 | NOUS-003, NOUS-004 | 217 |
| NOUS-006 | NOUS-005 | 239 |
| NOUS-009 | NOUS-007, NOUS-008 | 287 |

Se o banco seguir essa cadeia (o que não confirmei), um bloqueio na NOUS-002 travaria em sequência a 003, a 005 e a 006. Fica como hipótese a conferir com o item P0.

### Menções no código

- `src/modules/orchestration/application/use-cases/execute-task.use-case.spec.ts` e `usage-limit-pause-message.builder.spec.ts` usam NOUS-002 e NOUS-003 como dados de teste (pausa por limite de uso e retomada). São fixtures e não indicam o estado real dessas tarefas.
- `docs/arquitetura-operacional.md`, linha 55, descreve a retomada (`retoma NOUS-xxx`, só o dono): uma execução FAILED, ou concluída com revisão reprovada, volta para QUEUED. Esse é o caminho de retomada quando o bloqueio for falha de execução.

## 3. Permissões propostas (aprovar item por item)

Nenhuma destas permissões foi aplicada. A autorização genérica de "100% de permissão" não vale como aprovação de nenhum item.

**P0. Leitura restrita do histórico de bloqueio (pré-requisito, comum a todas as tarefas)**
- **O quê:** leitura (somente SELECT) de:
  - `project_tasks`: colunas `code`, `title`, `status`, `blocked_reason`, `result_summary`, `depends_on_task_ids`, `execution_task_ids`, `updated_at`;
  - `task_activities`: colunas `type`, `actor`, `from_status`, `to_status`, `summary`, `created_at`, ligadas por `project_task_id`;
  - comentários dos cartões do Trello cujo id está em `project_tasks.external_references -> 'trello' ->> 'cardId'`.
- **Onde:** só para os registros de código NOUS-002, NOUS-003, NOUS-004, NOUS-005, NOUS-006, NOUS-008, NOUS-009 e NOUS-010.
- **Para qual tarefa:** NOUS-011, para fechar o motivo das cinco tarefas bloqueadas e confirmar as duplicatas.
- **Forma (o dono escolhe uma):**
  - (a) **Export manual pelo dono**: o dono gera um arquivo com esses campos e o coloca no workspace. Não muda permissão nenhuma e é o caminho de menor risco.
  - (b) **Nova ferramenta de leitura no McpGateway** (por exemplo, `tbf_get_task_history`, recebendo uma lista fechada de códigos), concedida só ao papel Supervisor nesta tarefa. Retornaria os campos acima e os comentários do cartão, sem escrita. Isso exige uma tarefa de desenvolvimento própria, aprovada à parte.
  - (c) Liberar a leitura de `tbf_list_tasks` **não resolve**, porque essa ferramenta não devolve motivo de bloqueio nem comentários.
- **Fora da proposta:** escrita no banco ou no Trello, acesso a `.env` ou tokens, Bash irrestrito, leitura de outras tabelas ou de outros projetos.
- Decisão: ☐ Aprovado (forma: ___) ☐ Recusado

**P1. NOUS-002: correção ou permissão a definir após a leitura do histórico (P0)**
- **O quê / onde:** a definir após a leitura do histórico. Pelo roadmap, a tarefa roda testes locais sem rede (linha 181). Se o bloqueio for falta de permissão para testes, a proposta seria liberar apenas o comando de testes do repositório, nesta pasta e para esta tarefa, e não Bash geral.
- Decisão: ☐ Aprovado ☐ Recusado

**P2. NOUS-003: correção ou permissão a definir após a leitura do histórico (P0)**
- **O quê / onde:** a definir após a leitura do histórico.
- Decisão: ☐ Aprovado ☐ Recusado

**P3. NOUS-005: correção ou permissão a definir após a leitura do histórico (P0)**
- **O quê / onde:** a definir após a leitura do histórico.
- Decisão: ☐ Aprovado ☐ Recusado

**P4. NOUS-006: correção ou permissão a definir após a leitura do histórico (P0)**
- **O quê / onde:** a definir após a leitura do histórico. Pelo roadmap, a tarefa envolve migração de dados (linha 249). Se o bloqueio for esse, a migração precisa de aprovação específica e não deve ser liberada de forma genérica.
- Decisão: ☐ Aprovado ☐ Recusado

**P5. NOUS-009: correção ou permissão a definir após a leitura do histórico (P0)**
- **O quê / onde:** a definir após a leitura do histórico.
- Decisão: ☐ Aprovado ☐ Recusado

**P6. Retomada das tarefas cujo bloqueio for falha de execução**
- **O quê:** o dono manda "retoma NOUS-xxx" para cada tarefa em que o histórico (P0) mostrar falha de execução sem falta de permissão (fluxo em `docs/arquitetura-operacional.md`, linha 55). Não precisa de permissão nova.
- **Para qual tarefa:** só as que o P0 classificar como falha de execução.
- Decisão: ☐ Aprovado ☐ Recusado

## 4. Duplicatas e sobreposições (recomendação provisória)

A comparação usa os títulos e objetivos do roadmap. Como os registros do banco podem ter títulos diferentes, **toda recomendação abaixo é provisória até o P0**.

| Grupo | No roadmap | Avaliação | Recomendação provisória |
|---|---|---|---|
| NOUS-003 x NOUS-009 | 003: remover a promoção de operação ausente ou inválida para `Development` e negar por padrão (linhas 183 a 197). 009: validar o plano estruturado e os critérios de aceite (linhas 285 a 299). | Sobreposição parcial: as duas validam a operação contra as permissões (003 passo 3; 009 passo 2, "operação compatível com os passos"). Os objetivos são diferentes: 003 trata do worker e da execução, 009 do contrato do plano. | Manter as duas. Deixar a validação "operação x permissões" só na 003, e a 009 passa a depender dela. Se no banco os títulos forem iguais, unificar na 003. |
| NOUS-004 x NOUS-010 | 004: isolar contas antes de compor o contexto (linhas 199 a 213). 010: dar ao James o estado real e um resumo (linhas 301 a 315). | Sobreposição pequena: o passo 5 da 010 repete a proteção contra dados de outra conta, que é o objetivo da 004. Fora isso, não há sobreposição. | Manter as duas. Tirar da 010 a parte de isolamento de conta e referenciar a 004. |
| NOUS-002 x NOUS-005 x NOUS-008 | 002: cenários de teste reproduzíveis (linhas 167 a 181). 005: idempotência da entrada e dos efeitos (linhas 215 a 229). 008: planejamento profissional na conta de trabalho (linhas 269 a 283). | Pelo roadmap, **não há sobreposição real**: são testes, deduplicação e roteamento de conta. A 002 é a base de testes das outras duas. | Manter as três. Se no banco elas tiverem títulos ou objetivos equivalentes (por exemplo, todas como "cenários" ou "rodar testes"), unificar na de menor número e encerrar as demais. Decidir após o P0. |

## 5. Pendências

1. Aprovar ou recusar o P0. Sem ele, o motivo das cinco tarefas continua não verificado.
2. Depois do P0, preencher a coluna "Motivo" e a classificação (permissão, credencial, dependência, falha de execução ou motivo não registrado) e substituir os itens P1 a P5 por permissões concretas (comando, diretório ou ferramenta).
3. Confirmar no banco se os códigos NOUS-002 a NOUS-010 correspondem aos itens do roadmap. A NOUS-011 já não corresponde.
4. Rever as recomendações de duplicata com os títulos reais.
5. Nada foi alterado: permissões, agentes, McpGateway, configuração, Trello e Slack ficaram como estavam, e não houve commit nem push.

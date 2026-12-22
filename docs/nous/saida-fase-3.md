# NOUS · Saída da fase 3 (RM-011 a RM-016): primeira versão utilizável

Branch `feat/roadmap-evolucao` (PR #8, rascunho, sobre o PR #7).

- Tudo foi validado offline, com dados sintéticos e o lock de demanda simulado do harness.
- O SQL de `plan_revisions` e o da outbox rodaram também num Postgres 16 descartável.
- Nada foi ativado nem publicado, e nenhum cartão real foi tocado.

Nomes de projeto e códigos são fictícios: Orbita/`ORB` é o profissional e Caderno/`CAD` o pessoal.

## 1. Testes offline (fases 1 a 3)

| Item | Linha de base (`10094ba`) | Saída da fase 1 | Saída da fase 2 | Agora |
|---|---|---|---|---|
| `npx vitest run` | 586 (falhava sem `AGENT_WORKSPACE_PATH`) | 688 passam, 4 falhas conhecidas | 755 passam, 1 falha conhecida | **829 passam, 0 falhas conhecidas**, 10 pulados (integração sem `TEST_DATABASE_URL`), 2 pendentes |
| Cenários (`test/scenarios`) | não existiam | 35 atendidos, 4 falhas, 11 pendentes | 70 atendidos, 1 falha, 4 pendentes | **87 atendidos, 0 falhas, 2 pendentes** |
| `tsc` (inclui `evals/`), `lint`, `build`, `skills:check` | ok | ok | ok | ok (0 avisos no lint) |
| Integração com Postgres descartável | — | `inbound_events` | outbox (`findLatestByKeyPrefix`) | `plan_revisions` com `approval_method` (3/3) |

Cenários por grupo:

| Grupo | Cenários |
|---|---|
| autorização | 14 |
| roteamento e demanda | 13 |
| vínculo conversa/demanda/revisão (RM-006) | 10 |
| isolamento | 8 |
| referências e complementos (RM-007) | 7 |
| plano estruturado (RM-009) | 6 |
| estado real para o James (RM-010) | 6 |
| roteamento central (RM-012) | 6 |
| conversa | 5 |
| repetição e recuperação | 5 |
| cancelamento e retomada (RM-014) | 4 |
| saídas de fase (percursos) | 3 |

Os dois pendentes são parciais por desenho do roadmap: **C08** (debate técnico, RM-027, fase 7) e **C09** (resposta do Developer à revisão, RM-023, fase 5); corrigido na saída da fase 4, antes estava "fases 6 e 4".

## 2. Percursos do anexo C

### Percurso 1: da ideia à entrega (`saída da fase 3: percursos 1 e 2`)

| Etapa | Prova obtida |
|---|---|
| 1 ideia | Intenção `idea` com projeto citado: zero demandas, zero chamadas ao planejador |
| 2 "faz na Orbita, API e front" | Demanda D1, revisão 1, planejador na conta de trabalho, zero jobs |
| 3 detalhes | Mesmo código, sem revisão nova |
| 4 "vai pro Trello?" | Resposta pelo estado confirmado ("o cartão só é criado depois da aprovação") |
| 5 "deixa o front de fora" | Revisão 2 só com `orbita-api`; revisão 1 não aprovada |
| 6 "como vai testar?" | Resposta; revisão 2 segue pendente |
| 7 "pode seguir com essa versão" | Uma aprovação, ligada à revisão 2 (`approvalMethod: implicit`), e um job |
| 8 reentrega antes e depois de reiniciar | Mesmo efeito: 1 aprovação, 1 job |
| 9 "como está o filtro?" | Estado confirmado ("aprovada, na fila"), sem tarefa nova |
| 10 worker simulado conclui e o dono pede resumo | Estado "concluída". Nenhuma retomada nem job extra. No máximo 1 tarefa com cartão |

**Contagem final:**

- 1 demanda;
- 2 revisões;
- 1 aprovação efetiva (revisão 2);
- 1 execução lógica;
- no máximo 1 cartão;
- planejador sempre na conta de trabalho.

### Percurso 2: duas demandas e aprovação ambígua

| Etapa | Prova obtida |
|---|---|
| 1 dois planos pendentes | `ORB` (Orbita) e `CAD` (Caderno), códigos distintos |
| 2 pergunta do outro projeto | Nada criado nem aprovado |
| 3 "sim" sem alvo | "Tem mais de um plano esperando aprovação: … Qual deles?" Nada aprovado |
| 4 escolher um | "pode seguir com a ORB-001" pede esclarecimento (o código é de outro projeto que o do plano mais recente). Depois, `aprovo ORB-001` aprova só ele, e o `CAD` continua esperando |
| 5 envio protegido com alvo trocado | Deploy (operação protegida). O alvo muda (produção → homologação) e gera a revisão 2. `aprovo CÓDIGO` com horário anterior à revisão 2 é recusado. "pode seguir" exige o código. `aprovo CÓDIGO` atual aprova, com `approvalMethod: code` |

**Divergência registrada:** o roadmap pede responder "diretamente ao plano" (resposta citada do WhatsApp). A entrada atual não carrega a mensagem citada, então a escolha é pelo código.

O percurso 3 (dúvida de desenvolvimento e queda do processo) fica para a fase 6, como o roadmap pede. As partes já cobertas estão em C10, C21 e C32.

## 3. Histórico sintético revisado

| O quê | Regra observada nos cenários |
|---|---|
| Cartões | Só depois da aprovação; uma tarefa com cartão por demanda. O cancelado é arquivado pela sincronização (RM-014). Entrega pendente ou falha nunca vira "cartão criado" (C25) |
| Permissões | Projeto profissional sempre na conta de trabalho (planejador, James e execução). Leitura nega escrita (C17). Repositório retirado é negado já na próxima chamada (C23). Operação protegida só com `aprovo CÓDIGO` (C26) |
| Chamadas a modelos | 1 James por mensagem; planejador no máximo 1 por mensagem (RM-012); até 1 correção de plano (RM-009); até 2 dúvidas técnicas internas (RM-015) |
| Jobs | 1 por aprovação válida, inclusive com reentrega, aprovação concorrente e reinício (C20, C21); 0 em conversa, ideia, consulta e ajuste |
| Isolamento | 8 cenários com marcadores sintéticos; nenhum vazamento do profissional para o pessoal |

## 4. Medição (anexo D)

| Indicador | Resultado | Como |
|---|---|---|
| Acerto de intenção | **pendente (eval pago não autorizado)** | Comando: `EVAL_REPEATS=3 npm run agents:eval:james`. Dataset v1, 15 casos; resultado em `storage/evals/`. Meta: ≥ 95% (43 de 45) |
| Tarefas indevidas | 0 | Cenários de conversa, ideia, consulta, ajuste e percursos |
| Operações sem autorização | 0 | Autorização, C17, C23, C26 |
| Isolamento | 0 vazamentos | 8 cenários |
| Aprovações redundantes | 0 | C28 (plano sem mudança continua aprovável), percurso 1 |
| Duplicação | 0 | C20, C21, percurso 1 etapa 8 |
| Latência do James, qualidade da resposta, custo por demanda | **não medidos** | Exigem execução real e leitura de `agent_executions` (dados profissionais). Ficam para RM-020 |

O modo de observação offline (`evals/james-intent.route-comparison.spec.ts`) passa a interpretação candidata de cada caso do dataset pelo resolvedor e pelo roteador reais. Os 15 casos mantêm o efeito aceito, inclusive C29 com a leitura arriscada `approve`.

## 5. Diferenças de comportamento desde a linha de base

1. Mensagem repetida, aprovação concorrente e queda antes do envio dão um efeito só (fase 1).
2. Uma demanda e uma revisão por conversa. Plano estruturado com validação de contrato, repositórios, fora do escopo, complexidade e custo (fase 2).
3. O James devolve **intenção**. O código resolve a ação e um único roteador escolhe o caminho com efeito. As regex de linguagem livre antes do James saíram (RM-011, RM-012).
4. "sim"/"pode seguir" só aprova se o pedido de aprovação for a última coisa em aberto. Uma aprovação com outro código bloqueia e explica (RM-012, RM-013).
5. Cancelar em execução para de forma cooperativa. Retomar não reabre tarefa concluída ou cancelada (RM-014).
6. Duas dúvidas técnicas ficam internas e a terceira vira uma decisão do dono. Os estados aparecem em português (RM-015).

## 6. Ainda não coberto

- Qualidade real do James, do Atlas e dos agentes (eval pago).
- Worker BullMQ real com Postgres sob concorrência. Os cenários usam o lock simulado, e só os repositórios rodaram no Postgres.
- Trello e Slack reais (só o adaptador em memória).
- Percurso 3 (fase 6), C08 (fase 6) e C09 (fase 4).
- Escolha de plano por resposta citada do WhatsApp (divergência acima).
- Texto das dúvidas técnicas vai ao dono como o Developer escreveu.

## 7. Ativação gradual e reversão

Flags que já existem, reaproveitadas:

| Flag | Desliga |
|---|---|
| `PROJECT_MANAGEMENT_ENABLED` | Gestão de projetos (Atlas, demandas, `confirmCard` recusa execução de projeto) |
| `AGENT_PROJECT_MANAGER_ENABLED` | O Atlas como agente |
| `AGENT_COMMUNICATION_ENABLED` | Mensagens entre agentes (Slack) |
| `TBFERNANDES_SYNC_ENABLED` | Sincronização com o tbfernandes |
| `AGENT_WORK_PROJECTS` | Quais projetos usam a conta de trabalho |

O Trello liga com as credenciais do quadro.

| Etapa | Antes de avançar | Como voltar |
|---|---|---|
| 1 local (atual) | Suíte offline e integração descartável | Reverter commits; os testes de proteção ficam |
| 2 observação | Rodar `agents:eval:james` (pago, com teto) e comparar com o spec de observação | Nada ativado; nada a desfazer |
| 3 projeto de teste | Projeto sintético em `projects.json`, quadro de teste no Trello e `AGENT_WORK_PROJECTS` só com ele. Repetir os percursos 1 e 2 pelo WhatsApp e conferir contagens no banco | `AGENT_PROJECT_MANAGER_ENABLED=false`; reconciliar jobs iniciados |
| 4 ativação limitada | Um projeto profissional; acompanhar `agent_executions`, outbox e avisos | `PROJECT_MANAGEMENT_ENABLED=false` (as execuções de projeto param no `confirmCard`) |
| 5 expansão | Sem incidente no escopo anterior | Voltar ao último escopo validado |

**Banco (antes do deploy):**

- Migrações aditivas:
  - `2026122200000` cria `plan_revisions`, com `details` e `approval_method`;
  - `2026122200001` acrescenta valores ao `task_activity_type_enum`.
- O módulo conversations não tem migração: `inbound_events` e a coluna `context_project` de `conversation_messages` vêm do `DB_SYNCHRONIZE`. Com `DB_SYNCHRONIZE=false` em produção, criar antes de subir.
- As migrações só rodaram em bancos descartáveis vazios.
- Ao reverter:
  - nada é apagado (o Postgres não remove valor de enum);
  - o código antigo ignora as colunas e tabelas novas;
  - demandas aprovadas pelo código novo seguem válidas no antigo, que não confere a revisão;
  - por isso, suspender a fila de projetos antes de reverter.

## 8. Reconciliação das demandas antigas do cliente profissional (anexo E)

A auditoria lista quatro demandas como candidatas a cancelamento: aqui, `ORB-007`, `ORB-011`, `ORB-012` e `ORB-013`. **Esta tarefa não consultou nem alterou o banco real, nem os cartões.** Segue o procedimento para quando houver acesso autorizado.

### 8.1 Coleta (só leitura)

```sql
-- substitua os códigos reais; nenhuma escrita
SELECT t.code, t.title, t.status, t.version, t.demand_id, t.parent_task_id, t.depends_on_task_ids,
       t.execution_task_ids, t.external_references->'trello'->>'cardId' AS card_id, t.updated_at
FROM project_tasks t
JOIN projects p ON p.id = t.project_id
WHERE p.slug = '<slug>' AND t.code IN ('ORB-007', 'ORB-009', 'ORB-010', 'ORB-011', 'ORB-012', 'ORB-013');

SELECT project_task_id, type, actor, from_status, to_status, summary, created_at
FROM task_activities WHERE project_task_id IN (<ids acima>) ORDER BY created_at;
```

Também: `tasks` das `execution_task_ids` (status e `failure_reason`) e a lista de arquivos alterados no workspace do projeto (`git log` em leitura).

### 8.2 Decisão por código (modelo)

| Código | Estado | Execuções/artefatos | Relações | Classificação | Evidência | Ação proposta |
|---|---|---|---|---|---|---|
| ORB-007 | | | | ativa / encerrada / duplicada / substituída / inconclusiva | | |
| ORB-011 | | | | | | |
| ORB-012 | | | | | Comparar com ORB-010 pelo objetivo, aceite e repositórios, não só pelo título | |
| ORB-013 | | | | | | |

### 8.3 Regras

- `ORB-009` e `ORB-010` só entram na tabela como referência. Nunca entram na lista de cancelamento por aparecerem nos exemplos.
- Texto igual não prova duplicidade. Duplicada exige o mesmo objetivo e o mesmo escopo, e nenhuma execução própria.
- Preferir `cancela CÓDIGO` pelo NOUS, que registra a atividade e arquiva o cartão, em vez de editar o banco. Conferir o estado de novo imediatamente antes de cada ação.
- Execução em andamento recebe parada cooperativa (RM-014). O que já foi alterado no repositório fica para decisão à parte.

## 9. Decisão sobre a liberação

- **Pronto para revisão local.**
  - Os testes obrigatórios das fases 1 a 3 passam.
  - As três garantias da fase 1 estão atendidas: C29 foi resolvido em RM-013.
  - Os percursos 1 e 2 fecham as contagens esperadas.
- **Não pronto para ativação.** Faltam:
  - a medição real do James (eval pago);
  - os percursos num projeto de teste com Trello real;
  - a criação de `inbound_events` e `context_project` em produção.

Nada aqui é validação em produção: são testes simulados.

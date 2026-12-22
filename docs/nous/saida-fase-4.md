# NOUS · Saída da fase 4 (RM-017 a RM-019): recuperar contexto e controlar a memória

Branch `feat/roadmap-evolucao` (PR #8, rascunho, sobre o PR #7).

- Tudo foi validado offline, com dados sintéticos.
- O SQL das quatro tabelas novas rodou também num Postgres 16 descartável, criado e destruído na hora.
- Nada foi ativado nem publicado. Nenhum banco real foi tocado, e o eval pago não foi rodado.

Nomes de projeto e códigos são fictícios. As duas contas sintéticas são a **pessoal** (Caderno/`CAD` e conversa geral) e a **de trabalho** (Orbita/`ORB`).

## 1. Testes offline

| Item | Saída da fase 3 | Agora |
|---|---|---|
| `npx vitest run` | 829 passam, 10 pulados, 2 pendentes | **887 passam**, 16 pulados (integração sem `TEST_DATABASE_URL`), 2 pendentes |
| Cenários (`test/scenarios`) | 87 atendidos | **106 atendidos, 0 falhas**, 2 pendentes |
| `tsc` (inclui `evals/`), `lint`, `build`, `skills:check` | ok | ok (0 avisos no lint) |
| Integração com Postgres descartável | `plan_revisions` | `user_directives` (3/3) e `memory_facts` + `conversation_summaries` + `memory_tombstones` (3/3) |

Cenários novos da fase 4:

| Grupo | Cenários |
|---|---|
| preferências explícitas (RM-017) | 5 |
| resumos e decisões por projeto (RM-018) | 6 |
| consulta, correção e esquecimento (RM-019) | 6 |
| saída da fase 4 | 2 |

Os dois pendentes não são desta fase. **C08** é o debate técnico (RM-027, fase 7), e **C09** é a resposta do Developer à revisão (RM-023, fase 5). Em `saida-fase-3.md` e em `cenarios.md` eles estavam marcados como "fases 6 e 4". O erro foi corrigido.

## 2. Demonstração com duas contas sintéticas

Bloco "saída da fase 4: memória com duas contas sintéticas":

| Passo | Pessoal | Trabalho (Orbita) |
|---|---|---|
| Criar | "No Caderno vou estudar à noite" → `personal/global` | "Na Orbita vamos usar Postgres" → `work/project:orbita` |
| Ler | a lista pessoal não mostra a decisão da Orbita | a lista da Orbita não mostra a decisão pessoal |
| Corrigir | — | "vai ser MySQL" → versão nova vigente, a anterior substituída |
| Apagar cruzado | `esquece #<código da Orbita>` numa rodada pessoal → "Não achei esse item na memória desta conversa." (igual a código inexistente), nada apagado | — |
| Apagar autorizado | `esquece #<código pessoal>` → apagado | proposta do James + `esquece #<código>` na rodada da Orbita → apagado |

A demonstração achou um defeito, corrigido antes do commit. Esconder do James as conversas sobre a memória também mudava o foco herdado: um `esquece #código` logo depois de uma listagem pessoal herdava o projeto da última mensagem visível. Agora o foco vem de todas as mensagens, e a lista filtrada serve só para o prompt.

## 3. Memória desligada

Com `CONVERSATION_MEMORY_ENABLED=false` (bloco da saída e RM-019):

- Nada entra no prompt nem é gravado: preferência, decisão e resumo.
- A consulta de status continua respondendo pelo estado confirmado.
- `aprovo CÓDIGO` continua criando a aprovação e o job (1 demanda, 1 aprovação, 1 job).
- O dono ainda consulta e apaga o que já estava guardado. Corrigir avisa que a memória está desligada.

## 4. Aceite por cenário do anexo D

| Id | Resultado | Prova |
|---|---|---|
| M01 | uma vigente, anterior substituída, próxima conversa só vê a nova | cenário + unidade + Postgres |
| M02 | exceção pontual não altera a preferência | cenário + resolvedor |
| M03 | texto colado tentando relaxar permissão é recusado | cenário + unidade |
| M04 | banco prevalece: estado confirmado antes da memória, resumo rotulado "não serve para status" | cenário + ordem do prompt (`conversational.agent.spec.ts`) |
| M05 | reprocessar o mesmo intervalo não duplica resumo nem fato (inclusive dois processos ao mesmo tempo) | cenário + unidade + Postgres (`ON CONFLICT DO NOTHING`) |
| M06 | memória indisponível: resposta com estado e histórico, sem memória | cenário + unidade |
| M07 | item esquecido não volta depois de reinício nem de resumo novo | cenário + unidade + Postgres |
| M08 | exclusão de outra conta negada sem revelar a existência | cenário |

## 5. Ainda não coberto

- **Qualidade real do modelo:** se o James reconhece "prefiro…", decisões e pedidos de memória, e se o resumidor separa decisão de hipótese. Exige o eval pago (`EVAL_REPEATS=3 npm run agents:eval:james`), que não foi rodado. O dataset ainda não tem casos de memória: falta acrescentar antes de medir (subir para `james-intents.v2.json`).
- **Paráfrase:** a lápide bloqueia o mesmo enunciado no mesmo escopo. Uma paráfrase diferente feita pelo resumidor ainda passaria. A mensagem de origem sai dos resumos futuros, o que reduz o risco, mas não o elimina.
- **Mensagens no mesmo milissegundo da marca do resumo** podem ficar de fora do próximo lote (caso raro).
- **Outro canal:** só o WhatsApp do dono tem memória. A API não lê nem grava.
- **Banco real:** as tabelas novas só existiram em bancos descartáveis.

## 6. Ativação e reversão

| Passo | Como |
|---|---|
| Criar as tabelas, se o `DB_SYNCHRONIZE` estiver desligado | Tabelas: `user_directives`, `memory_facts`, `conversation_summaries`, `memory_tombstones`. Enums: `memory_account_enum`, `memory_fact_kind_enum`, `memory_tombstone_kind_enum`. Índices únicos: `idx_user_directives_owner_id_account_scope_key` e `idx_memory_facts_owner_id_account_scope_subject` (parciais, `WHERE superseded_at IS NULL`), `idx_conversation_summaries_conversation_id_scope_to_message_id` e `idx_memory_tombstones_owner_id_kind_fingerprint`. Gerar a migração a partir das entidades num banco descartável e revisar antes. |
| Ligar | `CONVERSATION_MEMORY_ENABLED=true` (padrão) e `CONVERSATION_MEMORY_CONTEXT_CHARS=2000` |
| Reverter sem perder nada | `CONVERSATION_MEMORY_ENABLED=false`: para de ler e gravar. Status, aprovações e execução não dependem da memória. |
| Apagar toda a memória | Só com autorização do dono e fora do WhatsApp: esvaziar as quatro tabelas. O histórico da conversa (`conversation_messages`) e os dados operacionais não fazem parte da memória. |

Custo esperado do resumo: uma chamada ao `conversation-summarizer` (modelo econômico, sem ferramentas, `maxTurns: 1`) por conta ou projeto do lote, a cada 10 a 60 mensagens que saem da janela. Nada roda por mensagem.

## 7. Decisão

**Pronto para revisão local, não para ativação.**

- A favor: os 8 cenários de memória do anexo D passam offline, o SQL das quatro tabelas passa no Postgres descartável e a memória desligada não afeta status nem aprovações.
- Faltam:
  - o eval pago, com casos de memória no dataset;
  - a criação das tabelas no banco real, se o synchronize estiver desligado;
  - a revisão das decisões marcadas "para revisão" em `decisoes.md` (RM-017 a RM-019).

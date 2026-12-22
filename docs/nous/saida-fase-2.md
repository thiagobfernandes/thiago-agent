# NOUS · Saída da fase 2 (RM-006 a RM-010)

Branch `feat/roadmap-evolucao` (PR #8, rascunho, sobre o PR #7). Tudo foi validado offline com um projeto profissional sintético (Orbita, repositórios `orbita-api`, `orbita-front` e `orbita-docs`). O SQL novo também rodou num Postgres 16 descartável. Nada foi ativado em produção nem tocou o Trello ou o banco reais.

## Percurso 1 do anexo C, etapas 1 a 6

Teste: `test/scenarios/nous-scenarios.spec.ts`, bloco "saída da fase 2". Ele usa `createNousScenario`, com o Atlas, o rastreador, a outbox e o diário reais sobre repositórios em memória. O James é roteirizado e o planejador também. Toda chamada ao planejador foi na conta de trabalho.

| Etapa | Mensagem | Demandas | Revisões | Cartões (entregas `trello:`) | Aprovações | Jobs |
|---|---|---|---|---|---|---|
| 1 | "Tô pensando em colocar um filtro de distância na Orbita. O que acha?" | 0 | 0 | 0 | 0 | 0 |
| 2 | "Faz isso na Orbita, API e front." | 1 (D1) | 1 (V1, revisão 1 na mensagem) | 0 | 0 | 0 |
| 3 | "Mas cadê os detalhes das tarefas?" | 1 | 1 (lê V1 com critérios e passos) | 0 | 0 | 0 |
| 4 | "Você vai colocar no Trello?" | 1 | 1 (estado confirmado: "o cartão só é criado depois da aprovação") | 0 | 0 | 0 |
| 5 | "Pensando melhor, deixa o front de fora." | 1 (mesmo código) | 2 (V2 só com `orbita-api`; V1 continua sem aprovação) | 0 | 0 | 0 |
| 6 | "Antes de aprovar, me explica como vai testar." | 1 | 2 (V2 segue pendente) | 0 | 0 | 0 |

O produto cria o cartão depois da aprovação, não ao salvar o plano. Por isso a contagem de cartões fica em zero até a etapa 6, como o anexo C prevê para esse caso. As etapas 7 a 10 dependem da aprovação vinculada à versão (RM-013) e da retomada (RM-014), da fase 3.

## O que a fase 2 entregou

| Tarefa | Resultado |
|---|---|
| RM-006 | `plan_revisions`: cada plano exibido é uma revisão numerada da demanda. A aprovação recusa um plano que mudou depois da mensagem (C22). Com dois planos pendentes, o James pergunta qual (C18). O último plano continua consultável (C15) |
| RM-007 | Complemento antes da aprovação revisa a mesma demanda (mesmo código). Pergunta, nota, ajuste, retirada e pedido novo ficam separados. Retirar um repositório durante a execução bloqueia o próximo efeito |
| RM-008 | Planejamento profissional sem conta de trabalho bloqueia com a causa em vez de inventar um plano local (C19) |
| RM-009 | Plano estruturado validado no backend: repositório, operação, critério e checklist. O modelo tem uma correção, depois vem a recusa controlada. WhatsApp e cartão mostram a mesma revisão (C04, C24) |
| RM-010 | Estado confirmado das demandas para o James, com a situação do cartão separada da tarefa (C03, C06, C25, C30) |

Suíte: 755 testes passam, 1 falha conhecida (`it.fails` C29, RM-013), 10 pulados (integração com Postgres sem `TEST_DATABASE_URL`) e 4 pendentes. `tsc`, `lint`, `build` e `skills:check` passam.

## O que não foi validado

- Comportamento real do James e do Atlas com os campos e seções novos. Isso só aparece no eval pago (`npm run agents:eval`), que não rodou.
- Migrações `2026122200000` (`plan_revisions`, com `details`) e `2026122200001` (valores novos do enum de atividades) num banco com dados. Rodaram só em banco vazio descartável.
- Trello real: nenhuma chamada à API.

## Recomendação

Mantém-se a da fase 1: não ativar em produção antes de C29 (RM-013), o primeiro item da fase 3.

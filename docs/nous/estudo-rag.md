# NOUS · Estudo de RAG e busca vetorial (RM-029)

**Decisão: adiar a busca vetorial.** A condição de início do roadmap não foi comprovada: não há exemplos reais e recorrentes de decisão autorizada que a recuperação de hoje não encontra. O banco real não foi lido.

Com dados sintéticos, a medição mostra duas coisas:
- a falha que existe hoje se resolve sem serviço novo;
- só a paráfrase sem nenhuma palavra em comum precisaria de busca semântica.

## 1. Como a memória é recuperada hoje

`ProjectMemoryService.buildContext` chama `findActive`, que devolve os fatos e decisões vigentes do escopo da rodada (dono, conta e escopo, sem substituídos nem vencidos). São **os 8 mais recentes** (`MAX_CONTEXT_FACTS`), e o resumo mais recente vem junto. A pergunta do dono não entra na seleção.

Consequência: enquanto um escopo tem até 8 fatos vigentes, o James vê todos. A partir do 9º, as decisões mais antigas saem do prompt, por mais relevantes que sejam.

## 2. Medição (dados sintéticos)

O dataset está em `evals/datasets/memory-retrieval.v1.json`:
- 12 gravações no projeto pessoal Caderno, uma delas substituindo a anterior do mesmo assunto, o que deixa 11 fatos vigentes;
- 2 fatos no projeto profissional Orbita, com termos parecidos ("fila", "banco");
- 1 preferência global;
- 7 consultas: direta, paráfrase, fato substituído, decisões antigas e escopo profissional.

O teste é `evals/memory-retrieval.benchmark.spec.ts`. A parte offline roda no `npm test`. A parte do Postgres rodou num Postgres 16 descartável em 22/12/2026.

| Estratégia | Encontrou (dos 8 primeiros) | Perdeu | Fora do escopo | Versão substituída |
|---|---|---|---|---|
| Atual: 8 mais recentes do escopo | 4/7 | Q04, Q06 (decisões antigas), Q05 (antiga e paráfrase) | 0 | 0 |
| Termos em comum sobre os vigentes do escopo, em memória | 6/7 | Q05 | 0 | 0 |
| Busca textual do Postgres (`to_tsvector('portuguese')` + `ts_rank`), sem extensão | 6/7 | Q05 | 0 | 0 |

- **Q05** ("posso deixar o projeto público?" contra "MIT, código aberto") não tem nenhuma palavra em comum com o fato. É o único caso em que embeddings acrescentariam algo.
- **Isolamento.** Em todas as estratégias, o filtro de dono, conta e escopo roda antes da ordenação. Nenhum fato do Orbita apareceu numa consulta do Caderno, e vice-versa. O critério do roadmap ("uma única recuperação fora do escopo reprova") foi cumprido.
- **Substituídos.** Nenhuma estratégia devolveu a versão antiga do "banco de testes".
- **Latência e custo.** Com 15 linhas não há o que medir. A busca textual não chama modelo nem serviço, e o custo é o de um índice GIN, se um dia for preciso.

## 3. O que o dono pode conferir no banco real

Esta consulta só lê, e mostra quantos fatos vigentes cada escopo tem:

```sql
SELECT account, scope, count(*) AS vigentes
FROM memory_facts
WHERE superseded_at IS NULL AND (valid_until IS NULL OR valid_until > now())
GROUP BY account, scope
ORDER BY vigentes DESC;
```

- Se nenhum escopo passar de 8, a recuperação atual já entrega tudo, e não há o que melhorar.
- Se algum passar e o James esquecer decisões antigas desse escopo, o próximo passo é ordenar o `findActive` pela busca textual, desempatando pela data. É a linha 3 da tabela: sem serviço novo, reversível e testada aqui.

## 4. Experimento de busca vetorial (só se Q05 virar padrão real)

O roteiro abaixo fica registrado e não foi executado. Use só se, depois da busca textual, aparecerem casos reais e recorrentes de paráfrase sem palavra em comum.

- **Isolado.** `pgvector` num Postgres descartável, nunca no de produção, com uma tabela de embeddings ao lado de `memory_facts`.
- **Processamento.** Um embedding por fato vigente (assunto e enunciado, até 300 caracteres), com a origem (`source`) e o id do fato.
- **Atualização e exclusão.**
  - Quando um fato é substituído, o vetor antigo é apagado.
  - O "esquece" (lápide) apaga o vetor na mesma transação.
  - Fato vencido sai pelo mesmo filtro de `valid_until`.
- **Filtragem antes da busca.** Dono, conta e escopo entram no `WHERE`, antes da distância vetorial. Uma recuperação fora do escopo reprova o experimento.
- **Custo.** Uma chamada de embedding por fato gravado e uma por pergunta. O modelo de embedding precisa respeitar a separação de conta: conteúdo profissional não vai a serviço da conta pessoal.
- **Comparação.** Presença da fonte certa nos 8 primeiros, resposta fundamentada, latência e custo, sobre este dataset e sobre os casos reais que motivaram o experimento.
- **Reversão.** Apagar a tabela de embeddings. A recuperação volta ao `findActive`.

**Fine-tuning não é mecanismo para guardar fatos que mudam.** Os fatos ficam no banco, com substituição e lápide (RM-018 e RM-019).

## 5. Limitações

- O dataset é pequeno e foi escrito por quem conhece o código: mostra o mecanismo, não a frequência real.
- A busca textual não foi testada com fatos em inglês nem com siglas. O dicionário `portuguese` corta sufixos do português.
- O resumo da conversa (`conversation_summaries`) não entrou na medição: só existe o mais recente por escopo, sem seleção por pergunta.

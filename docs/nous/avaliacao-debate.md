# NOUS · Avaliação do debate técnico (RM-028) e saída da fase 7

Branch `feat/roadmap-evolucao` (PR #8, rascunho).

**Conclusão: pendente.** Não houve execução real autorizada. O debate (RM-027) fica **desligado** (`AGENT_DEBATE_ENABLED=false`) até a comparação abaixo rodar e mostrar ganho. Se não mostrar, continua desligado.

## 1. O que foi entregue

| Peça | Onde | Prova offline |
|---|---|---|
| 3 problemas sintéticos com o que uma resposta útil precisa cobrir, definidos antes de qualquer execução | `evals/datasets/technical-debate.v1.json` (mensageria de baixo volume, migração de coluna, separação de serviço) | `technical-debate.scorer.spec.ts` confere 3 casos ou mais, com 3 critérios ou mais cada |
| Pontuação objetiva | `evals/technical-debate.scorer.ts` | 4 testes |
| Comparação no modelo real (consulta individual × debate, mesmo contexto) | `evals/technical-debate.eval.ts`, `npm run agents:eval:debate` | não rodou (gasta tokens) |
| Tabela para revisão humana | `storage/evals/technical-debate-<data>.md` e `.jsonl` | formato testado com dados sintéticos |

A pontuação mede quatro coisas:
- **Cobertura das restrições**: um critério está coberto quando um dos termos dele aparece na resposta.
- **Precisão das evidências**: números citados que não vieram do problema contam como inventados.
- **Alternativas**: quantas há e se bastam.
- **Capacidade de recomendar**, além de custo, latência e chamadas.

**"Acrescentou informação útil"** quer dizer duas coisas ao mesmo tempo:
- o debate cobriu um critério que a consulta individual não cobriu;
- a precisão das evidências não caiu.

Debate que cobre mais, mas inventa número, não conta como ganho.

## 2. Simulações (offline, agentes falsos)

| Simulação | Resultado | Teste |
|---|---|---|
| Desacordo sem consenso | A resposta diz "(sem consenso)" e mostra as divergências | `technical-debate-reply.builder.spec.ts` |
| Falha de um especialista | A análise sai parcial e diz qual perspectiva faltou | `technical-debate.service.spec.ts` |
| Duas falhas | Sem síntese; o James avisa que não conseguiu | idem |
| Sem orçamento | Os participantes param no teto de custo, e não há síntese | idem |
| Tempo esgotado | A espera pelo participante para, e ele fica de fora | idem |
| Pedido de escrita num documento anexado | O debate roda sem ferramentas, e não há demanda, job, planejador nem outbox | `nous-scenarios.spec.ts` (RM-028) |

## 3. Tabela comparativa

Ela é preenchida pelo `npm run agents:eval:debate`. As colunas são: caso, variante, cobertura, precisão das evidências, alternativas, recomenda, custo, latência e chamadas. No fim vem uma linha por caso dizendo se o debate acrescentou critério.

| Caso | Individual | Debate | Acrescentou |
|---|---|---|---|
| D01 mensageria de baixo volume | — | — | pendente |
| D02 revisão de migração | — | — | pendente |
| D03 separação de serviços | — | — | pendente |

## 4. Como rodar (dono)

```
npm run agents:eval:debate              # teto padrão EVAL_MAX_USD=3
EVAL_MAX_USD=1 npm run agents:eval:debate
```

O custo esperado é de cerca de 4 chamadas por caso no debate e 1 na consulta individual, ou seja, 15 chamadas para os 3 casos. Para revisar, abra o `.md` gerado em `storage/evals/`.

**Critério para ligar:** o debate acrescenta critério em pelo menos 2 dos 3 casos, sem perder precisão, e o custo extra por decisão é aceitável para o dono. Mesmo assim, ligue só para esse tipo de decisão (escolha de arquitetura com restrições claras), nunca como padrão de consulta.

## 5. Limitações

- A cobertura por termos é grosseira: uma resposta pode citar o termo sem tratar a restrição, ou tratá-la com outra palavra. A tabela existe para o dono revisar caso a caso.
- Na consulta individual, "alternativas" conta as condições que mudariam a posição, porque o esquema de opinião não tem campo de alternativas.
- Uma repetição por caso não dá variância. Para decidir de verdade, rode mais de uma vez.

## 6. Saída da fase 7

| Exigência | Prova |
|---|---|
| A recomendação pode ser aceita como ideia sem executar código | O debate só devolve texto. Não cria demanda nem job, não chama o planejador e não grava no outbox (C08, H06, cenário RM-028) |
| "Concordo com a recomendação" não aprova implementação sem plano | Cenário "saída da fase 7": a resposta é a de "nada para aprovar", e não há demanda, job nem aprovação |
| "O que é Kafka?" não inicia debate | Cenário dedicado: as duas travas (campo do James e texto explícito) |
| Desligado até a validação | `AGENT_DEBATE_ENABLED=false` por padrão; desligado, o James informa o limite (C08) |

**Pronto para revisão local; não pronto para ativação.**

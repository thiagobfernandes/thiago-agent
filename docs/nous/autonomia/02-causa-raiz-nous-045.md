# Causa raiz da NOUS-045

## O que aconteceu (confirmado no banco)

1. A tarefa parou com uma pergunta ao dono.
2. Às 02:16:50 a resposta criou a execução `933b2e81` e pôs a tarefa em `in_development`.
3. O cartão foi movido e confirmado no Trello. O passo seguinte, `releaseReadyTask`, só liberava tarefa em `todo`, então saiu sem enfileirar.
4. A execução ficou `QUEUED`, sem job e sem agente. Por ser a vigente, também segurou 046 a 049.

O cartão dizia "em desenvolvimento" e nada rodava. O defeito entrou no PR #15, que criou a resposta a tarefa parada.

## Correção

- `trello-card.outbox-handler.ts` libera qualquer status ativo cuja lista do cartão confere. O teste de regressão falha no código antigo e passa no novo.
- O vigia recoloca na fila qualquer execução sem job, seja qual for a causa.
- A resposta fica inteira em `human_decisions`.

## O que ainda falta na tarefa real

A execução real **não foi tocada**. Quando a versão nova subir:

1. O vigia vai reconhecer que a resposta foi gravada com 1500 dos 3073 caracteres e **não** vai executar: pede para reenviar.
2. Depois do reenvio (`responde NOUS-045: …`), a resposta completa a execução parada e ela anda, sem criar outra.
3. **Risco provado:** a tarefa é do tipo `documentation`, mas foi aprovada com categoria `technical_review`, só leitura. Se o Developer gravar `docs/nous/decisoes.md`, o fluxo recusa com "Alteração fora do escopo autorizado". 046, 047 e 048 têm a mesma categoria. Ver a opção em [16](16-seguranca-e-permissoes.md).

## Hipóteses descartadas

- Queda do processo: havia uma única execução aberta e nenhum agente `RUNNING`.
- Redis ou Trello fora: o cartão foi confirmado.

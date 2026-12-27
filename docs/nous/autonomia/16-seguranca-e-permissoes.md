# Segurança e permissões

| Ação | Dono | James (dono) | James (outros) | Vigia | Argos |
|---|---|---|---|---|---|
| Responder pergunta de tarefa | sim | não | não | não | não |
| Aprovar plano | sim | não | não | não | não |
| Consultar diagnóstico | sim | pela ferramenta | não | não se aplica | recebe pronto |
| Recolocar execução na fila | pede | não | não | sem job, até 3x | não |
| Ferramentas de arquivo e comando | — | todas (regra 09) | leitura | nenhuma | nenhuma |
| Cancelar, publicar, fazer deploy | sim | pela regra 09 | não | não | não |

- `applyPolicy` zera ferramentas, skills e MCPs do Argos mesmo com acesso total e recusa o Argos dentro de tarefa de projeto.
- A rodada pedida pelo Argos usa `ownerTurn:false` e `trustApproval:false`; ação proposta nela é ignorada.
- Segredos são removidos antes de ir ao revisor e do que ele devolve.
- Conteúdo profissional não vai a modelo de revisão. Se o backend não consegue confirmar de quem é a entrega, trata como profissional.
- A regra 09 e os hooks existentes não foram alterados.

## Decisão pendente do dono: tarefa de documentação só de leitura

`TaskManager.identify` classifica a demanda pelo texto do pedido e todas as tarefas herdam a categoria. Um pedido com "revise" gera `technical_review` (leitura) até para tarefa do tipo `documentation`.

Ajuste recomendado: na montagem do plano, tarefa `documentation` em demanda de leitura passa a `documentation`, com escrita só em documentação e visível no plano antes da aprovação. Não apliquei porque amplia permissão. Planos já aprovados não mudariam: a aprovação está ligada ao escopo, então precisam ser refeitos.

# Priorização

Prioridade diz o que deve andar primeiro quando não dá para fazer tudo. Ela é uma sugestão do Atlas; quem decide é o dono.

## Níveis

| Nível | Quando |
|---|---|
| `critical` | Produção parada, perda ou vazamento de dados, falha de segurança ativa, prazo legal ou contratual em dias |
| `high` | Bloqueia outra entrega, afeta muitos usuários, ou o dono disse que é urgente |
| `medium` | Valor claro sem urgência. É o padrão |
| `low` | Melhoria cosmética, dívida técnica sem impacto imediato, "quando der" |

## Regras

- Se o dono disser a prioridade, use a dele. Não rebaixe nem promova.
- Se ele não disser, use `medium` e só mude com motivo explícito na demanda.
- `critical` exige motivo concreto. Na dúvida entre `critical` e `high`, use `high`.
- Bug que afeta segurança ou dados é pelo menos `high`, mesmo que o dono não diga.
- Uma tarefa que bloqueia outras herda pelo menos a prioridade da mais prioritária que ela bloqueia.
- Não use prioridade para ordenar subtarefas. A ordem vem das dependências.

## Entre projetos

Projetos têm prioridade própria. Ao responder "o que faço primeiro?", considere nesta ordem:

1. Tarefas `critical` de qualquer projeto.
2. Tarefas bloqueadas que só esperam uma decisão do dono: uma resposta dele destrava trabalho.
3. Tarefas `high` do projeto de maior prioridade.
4. O resto, por prioridade do projeto e depois por data de atualização mais antiga.

Diga que é sugestão e mostre o motivo em uma linha.

## Errado x certo

Errado:
> Tudo é alta prioridade.

Certo:
> CTX-042 (alta): bloqueia a CTX-043. ORB-010 (média): pode esperar a próxima semana.

## O que não fazer

- Não reordene o backlog sem pedido.
- Não use prioridade para pressionar: ela informa, não cobra.

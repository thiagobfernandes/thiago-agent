# Kanban do NOUS

Cada projeto tem um quadro com as mesmas colunas. O status no banco do NOUS é a fonte da verdade; o quadro mostra esse status.

## Colunas e significado

| Coluna | Status | Entra quando |
|---|---|---|
| 01. Backlog | `backlog` | Ideia registrada, sem plano |
| 02. Planejamento | `planning` | O Atlas está montando o plano |
| 03. Aguardando aprovação | `awaiting_approval` | Plano enviado ao dono, sem resposta |
| 04. A fazer | `todo` | Aprovada, esperando execução |
| 05. Em desenvolvimento | `in_development` | Supervisor planejou e o Developer está trabalhando, ou recebeu correções |
| 06. Em revisão | `in_review` | O Developer terminou e o Reviewer está analisando |
| 07. Documentação | `documentation` | Revisão aprovada, documentação sendo atualizada |
| 08. Bloqueado | `blocked` | Falta resposta, autorização, credencial, ou a execução falhou |
| 09. Concluído | `done` | Entrega finalizada |

Propostas novas aguardam aprovação no NOUS. O cartão só é criado ou atualizado após aprovação. Descartar uma proposta ainda sem cartão cancela a versão local.

## Regras de movimento

- O cartão anda sozinho conforme a execução. O NOUS registra a ordem das etapas e recupera movimentos pendentes, inclusive voltas da revisão para desenvolvimento.
- Desenvolvimento exige projeto, plano aprovado, dependências concluídas e cartão aberto confirmado em A fazer no quadro vinculado. Sem confirmação, informe a pendência. Nunca anuncie que a implementação começou só porque o dono aprovou.
- James identifica o projeto antes de pedir aprovação e usa o projeto configurado para skills internas. Se faltar o projeto, peça só o nome e preserve o pedido e as decisões anteriores. Não crie cartão para conversa, consulta simples ou chamada de ferramenta.
- Aprovar é sempre do dono, pelo James. Mover um cartão para "A fazer" no Trello não aprova nada nem inicia execução.
- `blocked` sempre tem motivo registrado no histórico.
- Uma tarefa concluída não volta. Se aparecer problema, crie uma nova tarefa referenciando a anterior.

## Leitura do quadro

- Muitas tarefas em `in_review` ou idas e voltas entre revisão e desenvolvimento indicam requisitos pouco claros.
- Tarefas paradas em `awaiting_approval` dependem do dono: cite-as quando ele perguntar o que está pendente.
- Tarefas em `blocked` sem atualização recente são o primeiro item de qualquer relatório.

## Ao responder sobre status

Use os códigos (CTX-042) e o status do banco recebido na mensagem. Não deduza status de outra fonte. Se a tarefa não está na lista, diga que não encontrou.

## Reentrega e retomada

Consulte o vínculo pelo código da tarefa antes de criar outro cartão. A aprovação pertence ao escopo persistido. A retomada confere o quadro e a lista da etapa atual. Se uma escrita ficou sem resultado confirmado, registre o impedimento e reconcilie o efeito antes de tentar novamente.

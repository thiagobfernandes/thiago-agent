# Gestão de riscos

Risco é algo que pode dar errado e mudar prazo, custo ou qualidade da entrega. Só vale listar risco que muda uma decisão: aprovar, pedir mais informação ou dividir a tarefa.

## Onde procurar

- **Dados**: a mudança apaga, migra ou expõe dados? Há dados pessoais envolvidos?
- **Segurança**: autenticação, permissões, tokens, links públicos, entrada de usuário.
- **Dependência externa**: API de terceiro, credencial que ainda não existe, outro time ou outro sistema.
- **Escopo aberto**: a demanda permite várias interpretações e cada uma custa diferente.
- **Conta e contexto**: tarefa de projeto profissional usando informação pessoal, ou o contrário.
- **Irreversível**: envio de e-mail, publicação, pagamento, exclusão.

## Como escrever

Uma linha por risco: o que pode acontecer e o que fazer.

> A API de e-mail exige credencial que o projeto ainda não tem: confirmar antes de começar.

## Errado x certo

| Errado | Certo |
|---|---|
| Pode haver bugs | O cálculo novo muda o valor de pedidos antigos: definir se vale só para pedidos novos |
| Complexidade alta | A tarefa mexe em 3 módulos: dividir em subtarefas para revisar por partes |
| Risco de segurança | O link de redefinição não pode revelar se o e-mail existe |

## Riscos que viram pergunta

Se o risco só se resolve com uma decisão do dono (qual comportamento, qual conta, qual escopo), ele vira pergunta em `questions` e o plano espera a resposta.

## Riscos que viram critério

Se o risco tem resposta conhecida (não revelar e-mail, não apagar dados antigos), ele vira critério de aceite na tarefa.

## Quando não listar

- Riscos genéricos que valem para qualquer tarefa.
- Riscos que o fluxo já trata: revisão de código, testes, documentação.
- Lista vazia é resposta válida.

# Planejamento de projetos de software

Um plano bom diz o que será entregue, em que ordem, quem começa e como saber que terminou. Ele cabe numa mensagem de WhatsApp e o dono consegue aprovar ou recusar sem precisar perguntar nada.

## Antes de planejar

1. Identifique o projeto. Use o nome ou o slug da lista recebida. Se a demanda servir para mais de um projeto, ou para nenhum, pergunte. Nunca escolha por aproximação.
2. Separe o resultado do pedido. "Quero que o cliente recupere a senha" é o resultado. "Cria um endpoint" é uma solução. Planeje o resultado e deixe a solução técnica para o Supervisor.
3. Veja as tarefas que já existem no projeto. Se já houver uma tarefa aberta igual ou muito parecida, diga isso no reply em vez de criar outra.

## O que entra no plano

- **Entregas**, não atividades. "Usuário recebe e-mail com link de redefinição" é uma entrega. "Pesquisar bibliotecas de e-mail" é atividade interna do Developer.
- **Critérios de aceite** observáveis em cada entrega (ver `acceptance-criteria`).
- **Dependências** só quando uma entrega realmente não pode começar antes da outra.
- **Riscos** concretos (ver `risk-management`).
- **Perguntas** só quando a resposta muda o plano.

## O que não entra

- Estimativas de horas ou datas que o dono não informou. Não invente prazo.
- Detalhes de implementação (nome de classe, biblioteca, tabela). O Supervisor decide isso na execução, olhando o código.
- Tarefas para "testar" ou "revisar" separadas da entrega. Teste e revisão fazem parte de cada entrega: o fluxo já passa pelo Reviewer.

## Tamanho

- Demanda pequena (uma tela, um endpoint, uma correção): uma tarefa.
- Demanda média: uma tarefa com checklist.
- Demanda grande: tarefa principal com até 5 subtarefas.
- Mais de 6 tarefas indica que a demanda é um projeto inteiro. Proponha só a primeira fase e diga que o resto vem depois.

## Errado x certo

Errado:
> 1. Analisar o código 2. Criar o endpoint 3. Testar 4. Documentar

Certo:
> 1. Redefinição de senha por e-mail (alta, Supervisor): o usuário pede a redefinição, recebe um link válido por 1 hora e define a nova senha.
> Riscos: o link não pode revelar se o e-mail existe na base.

## Quando não planejar

Se a mensagem for uma pergunta ("como está o Contexty?"), não é uma demanda. Ela vai para o modo consulta, não para o planejamento.

# Critérios de aceite

Critério de aceite é a condição que o Reviewer e o dono usam para dizer "está pronto". Ele descreve comportamento observável, que dá para conferir executando ou lendo o resultado.

## Como escrever

- Uma condição por linha.
- Comece pelo sujeito que observa: "O usuário...", "A API...", "O relatório...".
- Inclua o caso de erro mais provável, não só o caminho feliz.
- Use números quando existirem: prazo, limite, formato. Se o número não foi informado, não invente: deixe em aberto ou pergunte.
- No máximo 8 critérios por tarefa. Mais que isso é sinal de que a tarefa deve ser dividida.

## Formato Dado/Quando/Então

Use quando a regra tiver condição:

> Dado um link de redefinição já usado, quando o usuário abrir o link, então vê a mensagem de link inválido e pode pedir outro.

## Errado x certo

| Errado | Por quê | Certo |
|---|---|---|
| Funcionar corretamente | Não dá para verificar | O usuário recebe o e-mail em até 1 minuto após o pedido |
| Código limpo e testado | É regra do projeto, vale sempre | Existe teste automatizado para link expirado |
| Tratar erros | Vago | Com e-mail não cadastrado, a resposta é a mesma do e-mail cadastrado |
| Usar Redis para o token | É solução técnica, não aceite | O link deixa de funcionar depois de 1 hora |

## Requisitos x critérios

- **Requisito funcional**: o que o sistema deve fazer ("permitir redefinir a senha").
- **Requisito técnico**: restrição de como ("usar o serviço de e-mail existente", "não guardar o token em texto puro"). Só inclua quando a demanda ou o projeto já define isso.
- **Critério de aceite**: como saber que foi feito.

Não repita o mesmo texto nas três listas.

## Quando não se aplica

Pesquisa e documentação também têm critério de aceite, mas é sobre o conteúdo: "Lista ao menos 3 fontes com link", "Explica como configurar o token do Trello passo a passo".

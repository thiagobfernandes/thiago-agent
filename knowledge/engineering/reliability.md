# Código confiável

Aplique ao que a mudança toca. Não adicione proteção contra falha que não pode acontecer.

## Erros

- Capture um erro só se for tratar, acrescentar contexto ou traduzir. Caso contrário, deixe subir.
- `catch` vazio, valor padrão que esconde falha e log sem reação são defeitos.
- Diferencie erro esperado (entrada inválida, não encontrado, conflito) de falha inesperada. O primeiro tem resposta própria; o segundo precisa ser visto.
- A mensagem diz o que falhou e com qual identificador, sem segredo nem dado pessoal.

## Chamadas externas

- Toda chamada de rede tem timeout.
- Repita só falha passageira e operação que possa ser repetida sem efeito duplicado. Limite as tentativas e aumente o intervalo entre elas.
- Trate a resposta como entrada não confiável: status, formato e campos ausentes.
- Decida o que acontece se o serviço estiver fora: falhar, adiar ou seguir sem ele.

## Escrita em banco

- Operação que lê para decidir e depois grava, ou que grava mais de uma coisa, roda numa transação.
- Regra de unicidade e saldo se garante no banco (restrição, atualização condicional ou trava), porque duas requisições podem passar juntas pela verificação no código.
- Não faça chamada de rede com a transação aberta. Efeito externo sai depois do commit.
- Atualização e exclusão têm filtro explícito, e o número de linhas afetadas importa.

```typescript
// Errado: dois pagamentos simultâneos leem o mesmo saldo, e um se perde
const wallet = await repository.findOneById(walletId)
await repository.update(walletId, { balance: wallet.balance + amount })

// Certo: transação, evento registrado uma vez só e soma feita pelo banco
await unitOfWork.run(async () => {
  const isNewEvent = await events.insertIfAbsent(eventId) // restrição única
  if (!isNewEvent) return
  await wallets.increment(walletId, amount)
  await statements.save(statement)
})
```

## Filas, webhooks e tarefas agendadas

- A mesma mensagem pode chegar duas vezes ou fora de ordem. Guarde um identificador do que já foi processado.
- Confirme o recebimento só depois de garantir o trabalho.
- Mensagem que sempre falha precisa de um destino, e não de repetição infinita.
- Webhook só é aceito com a assinatura conferida.

## Volume e recursos

- Listagem tem paginação ou limite. Consulta dentro de laço vira uma consulta só.
- Todo laço, fila em memória e recursão tem limite.
- Libere conexões, arquivos, timers e ouvintes também quando der erro.

## Mudança em dados e contratos

- Migração funciona com os dados que já existem: coluna obrigatória nova precisa de valor para as linhas antigas.
- Remover ou renomear campo, rota ou evento quebra quem usa. Procure os usos antes e, se houver consumidor externo, mantenha os dois por um tempo.
- Dinheiro em inteiro (centavos) ou decimal, nunca ponto flutuante. Data guardada em UTC, com fuso tratado na exibição.

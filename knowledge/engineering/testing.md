# Testes

## O que testar

Para cada comportamento novo ou alterado, cubra o que se aplicar:

- caminho principal;
- limites: vazio, zero, um, máximo, primeiro e último, valor logo antes e logo depois da regra;
- entrada inválida e a falha esperada, com o tipo do erro;
- dependência que falha, demora ou devolve algo inesperado;
- repetição da mesma operação e execução simultânea, quando houver escrita;
- permissão: quem pode, quem não pode e quem é dono de outro recurso.

Siga os testes do projeto: ferramenta, pasta, nomes e forma de montar dados.

## Ao corrigir um bug

1. Escreva um teste que reproduza o problema.
2. Rode e confirme que falha **pelo motivo do bug**, e não por erro de montagem.
3. Corrija a causa.
4. Rode de novo esse teste e os relacionados.

## O que faz um teste ser bom

- Verifica o comportamento observável: retorno, estado salvo, mensagem enviada. Não verifica métodos internos.
- Falha se a regra for quebrada. Na dúvida, estrague o código de propósito e veja se ele acusa.
- Tem um motivo claro para falhar, e o nome diz a situação e o resultado esperado.
- Não depende da ordem, do relógio, da rede, do fuso nem do estado deixado por outro.
- O valor esperado é escrito à mão. Se for calculado com a mesma fórmula do código, o teste repete o erro.

```typescript
// Ruim: repete a fórmula e só confere que algo foi chamado
expect(calculateTotal(items, coupon)).toBe(subtotal - (subtotal * coupon.percent) / 100)
expect(repository.save).toHaveBeenCalled()

// Bom: situação e resultado no nome, valor escrito à mão, efeito conferido
it('should charge 180 when a 10% coupon is applied to 200', () => {
  expect(calculateTotal([{ price: 50, quantity: 4 }], { percent: 10 })).toBe(180)
})
it('should not save the order when the payment is refused', async () => {
  payment.charge.mockRejectedValue(new PaymentRefusedError())
  await expect(checkout.execute(order)).rejects.toThrow(PaymentRefusedError)
  expect(repository.save).not.toHaveBeenCalled()
})
```

## Dublês

Use nas fronteiras: rede, banco, relógio, aleatoriedade. Não simule a própria unidade testada nem regras de domínio simples. O dublê precisa devolver o formato real da dependência, incluindo os erros; um dublê inventado aprova código que quebra em produção.

## Nunca

- Enfraquecer, pular ou apagar um teste para ele passar. Se a expectativa mudou, explique por quê.
- Adicionar espera fixa para esconder instabilidade. Aguarde a condição.
- Tratar cobertura como prova: linha executada sem verificação não foi testada.
- Dizer que passou sem ter rodado, ou sem dizer quais testes rodou.

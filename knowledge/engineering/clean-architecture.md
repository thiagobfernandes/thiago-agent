# Clean Architecture

Serve para que regra de negócio mude sem mexer em banco, HTTP ou fila, e vice-versa. **Num projeto que não usa essa arquitetura, siga a dele.** Antes de criar camada ou contrato, abra um recurso parecido do projeto e repita a forma.

## Camadas

| Camada | Faz | Não faz |
|---|---|---|
| Domínio | Regras, invariantes, transições de estado, contratos | Importar framework, ORM ou HTTP; ler variável de ambiente |
| Aplicação | Orquestra uma operação: carrega, aciona o domínio, salva, notifica | SQL, resposta HTTP, repetir regra do domínio |
| Infraestrutura | Implementa os contratos: banco, fila, APIs | Decidir regra de negócio |
| Interface | Valida o formato, chama o caso de uso, formata a saída | Acessar repositório, aplicar regra |

Os imports apontam para dentro: interface e infraestrutura → aplicação → domínio. O domínio não importa nenhuma delas.

## Errado: tudo no controller

```typescript
@Post(':id/cancel')
async cancel(@Param('id') id: string) {
  const order = await this.orderOrmRepository.findOneBy({ id })
  if (order.status === 'SHIPPED') throw new BadRequestException()
  order.status = 'CANCELLED'
  await this.orderOrmRepository.save(order)
  await axios.post(REFUND_URL, { id })
  return order
}
```

A regra só vale por HTTP: um cancelamento vindo da fila a ignora. Pedido inexistente quebra, o teste exige banco e rede, e a tabela vaza na resposta.

## Certo: cada decisão no seu lugar

```typescript
// domínio: a regra vale para qualquer canal
class OrderEntity {
  cancel(): void {
    if (this.status === OrderStatusEnum.SHIPPED) throw new OrderAlreadyShippedError(this.id)
    this.status = OrderStatusEnum.CANCELLED
  }
}

// domínio: contrato com a linguagem do negócio, sem citar a tecnologia
abstract class RefundPort {
  abstract request(orderId: string): Promise<void>
}

// aplicação: só a sequência
class CancelOrderUseCase {
  async execute(orderId: string): Promise<OrderOutputDTO> {
    const order = await this.orderRepository.findOneById(orderId)
    order.cancel()
    await this.orderRepository.save(order)
    await this.refund.request(order.id)
    return OrderOutputDTO.fromEntity(order)
  }
}
```

O controller chama `execute` e devolve o DTO. O adapter de `RefundPort` conhece a URL, o timeout e o formato do provedor. Se salvar e reembolsar precisam acontecer juntos, o reembolso sai por fila depois do commit.

## Onde colocar

1. Continua verdade se trocar o banco e o canal de entrada? **Domínio.**
2. É a ordem dos passos de uma operação? **Caso de uso.**
3. Só existe por causa de uma tecnologia? **Infraestrutura.**
4. É formato do que entra ou sai? **Interface.**

Casos que confundem:

| Situação | Lugar |
|---|---|
| Campo obrigatório, tamanho, tipo | Interface |
| "E-mail já cadastrado" | Caso de uso consulta; restrição única no banco garante |
| "Pedido enviado não cancela" | Entidade |
| Regra que envolve duas entidades | Função ou serviço de domínio |
| Transação | Caso de uso abre por um contrato; infraestrutura implementa |
| Converter linha do banco em entidade | Infraestrutura |
| Traduzir erro para status HTTP | Interface |

## Entre módulos

- Importe só o que o outro módulo publica (o `index` dele), nunca arquivo interno, tabela ou repositório.
- Se A precisa de B e B precisa de A, um deles declara um contrato e o outro o implementa, ou a parte comum vira um terceiro módulo.

## Quando não criar

- Contrato com uma implementação só se justifica em fronteira real: banco, rede, relógio, outro módulo.
- Caso de uso que apenas repassa uma leitura é aceitável se o projeto padroniza assim; não invente mais camadas em volta.
- Não reorganize código existente para "ficar limpo" se o pedido não for esse.

## Conferir antes de entregar

- Nenhum import do domínio aponta para framework, ORM ou outra camada.
- A mesma regra não aparece em dois lugares.
- Entidade de banco e payload de terceiros não passam da infraestrutura.
- Dá para testar a regra sem banco, rede ou servidor.
- O recurso novo tem a mesma forma dos que já existem.

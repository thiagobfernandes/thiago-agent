# SOLID

Use como diagnóstico de código difícil de mudar, não como meta. Aplicar um princípio precisa resolver um problema que já existe.

## S: um motivo para mudar

```typescript
// Errado: muda quando muda o cálculo, o layout do PDF ou o provedor de e-mail
class InvoiceService { calculateTax() {} renderPdf() {} sendEmail() {} }
```

- **Sinal**: nome com "e", dependências sem relação, teste que prepara coisas que não usa.
- **Correção**: separar pelo motivo da mudança, não pelo tamanho; um caso de uso coordena as partes.
- **Exagero**: dez classes de um método que sempre mudam juntas.

## O: variação nova entra sem editar as antigas

```typescript
// Errado: este if se repete no cálculo, no prazo e na etiqueta
if (shipping === 'express') price = 30
else if (shipping === 'pickup') price = 0

// Certo: um lugar por variação; esquecer uma não compila
const shippingRules: Record<ShippingEnum, ShippingRule> = { express: expressRule, pickup: pickupRule }
```

- **Sinal**: a mesma cadeia de condições por tipo em vários lugares.
- **Exagero**: ponto de extensão que ninguém pediu. Um `switch` num lugar só está bom.

## L: a subclasse cumpre o contrato inteiro

```typescript
// Errado: quem recebe Storage quebra em produção
class ReadOnlyStorage extends Storage { save() { throw new Error('not supported') } }
```

- **Sinal**: "não suportado", parâmetro ignorado, exigência maior que a da base, `instanceof` em quem chama.
- **Correção**: dividir o contrato (`Reader` e `Writer`) ou trocar herança por composição.

## I: depender só do que usa

```typescript
// Errado: para ler um usuário, recebe também delete, export e sync
constructor(private readonly users: FullUserRepository) {}

// Certo
constructor(private readonly users: UserFinder) {}
```

- **Sinal**: métodos vazios para cumprir o contrato; dublê de teste com métodos que não importam.
- **Exagero**: uma interface por método em todo o projeto. Se ele usa repositórios completos por padrão, siga.

## D: a regra depende de contrato

```typescript
// Errado: o teste precisa de rede, e trocar o provedor mexe na regra
class ChargeUseCase { private readonly stripe = new Stripe(process.env.STRIPE_KEY) }

// Certo: o contrato usa palavras do negócio, e a implementação é injetada
class ChargeUseCase { constructor(private readonly payment: PaymentPort) {} }
```

- **Sinal**: caso de uso que cria o próprio cliente de HTTP ou banco.
- **Erro comum**: contrato que copia o provedor (`createStripeIntent`). A dependência continua lá.
- **Exagero**: contrato para função pura ou utilitário estável.

## Decidir se vale abstrair

1. Há dois ou mais usos reais hoje? Se não, espere. Na terceira repetição da mesma regra, extraia.
2. Os trechos parecidos mudam pelo mesmo motivo? Se não, a semelhança é coincidência: deixe separado.
3. A abstração precisa de parâmetro booleano para cada uso? Então são coisas diferentes.
4. Quem lê entende mais rápido com ela? Se não, é cedo demais.

## Na revisão

Aponte o custo concreto, nunca só o nome do princípio.

- Ruim: "Fere o SRP."
- Bom: "A regra de desconto está em `cart.ts` e `checkout.ts`; a de `checkout.ts` não trata cupom vencido. Extraia uma só."

Se não der para dizer qual mudança ou defeito real o problema causa, não é pendência.

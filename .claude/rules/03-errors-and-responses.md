# Erros e respostas

## Lançando erros

Domínio e aplicação lançam **apenas** `DomainException` (`src/shared/domain/exceptions/domain.exception.ts`), com a mesma assinatura do antigo `ExceptionReasonDTO`:

```typescript
throw new DomainException(
  'create-task',            // identifier: '<operação>-<entidade>'
  'invalid payload',        // description: tipo do erro, curto, minúsculo
  'request text is required', // detail: mensagem detalhada
  ExceptionStatusEnum.BAD_REQUEST,
)
```

| `ExceptionStatusEnum` | Quando |
|---|---|
| `BAD_REQUEST` (400) | payload inválido, dado obrigatório ausente |
| `NOT_FOUND` (404) | entidade não existe (já lançado por `findOneById` via `BaseRepository.notFound()`) |
| `CONFLICT` (409) | estado incompatível (transição inválida, duplicidade) |
| `UNPROCESSABLE` (422) | regra de negócio violada com payload válido |
| `INTERNAL` (500) | falha de dependência externa (API, agente) |

- O domínio **não** conhece HTTP: `ExceptionStatusEnum` é traduzido pelo `DomainExceptionFilter` (registrado globalmente no `InfrastructureModule`).
- Exceções HTTP do Nest (`UnauthorizedException`, `ForbiddenException`) só na camada `presentation` (guards, controllers).
- Validação de formato (Joi) acontece na borda e gera 400 automaticamente pelo `StandardSchemaValidationPipe`.
- Nunca engula erro com `catch` vazio. Se capturar, trate (ex: marcar task como FAILED e notificar) e relance quando o chamador precisar saber.

## Respostas HTTP

Todo controller retorna `ResponseDTO`:

```typescript
return new ResponseDTO(HttpStatus.CREATED, 'Task created', taskOutputDTO)
```

- `statusCode` igual ao `@HttpCode` do handler.
- `message` curta, em inglês, `'<Entity> <past-participle>'`: `'Task created'`, `'Task retrieved'`.
- `data` é sempre um DTO de saída, **nunca** uma entidade de domínio ou ORM entity.
- Erros saem como `ErrorResponseDTO` `{ statusCode, identifier, description, message }`.
- Webhooks de terceiros respondem no formato que o provedor exige (ex: verificação do WhatsApp retorna o `hub.challenge` puro).

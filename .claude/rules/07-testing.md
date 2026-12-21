---
paths:
  - "src/**/*.spec.ts"
  - "test/**"
---

# Testes

- Vitest (ESM): `vi.fn()`, `describe`/`it`/`expect` globais. Rodar: `npm test`.
- Spec ao lado do arquivo: `create-task.use-case.spec.ts`.
- **Domínio**: teste as invariantes da entidade sem mocks.
- **Casos de uso**: instancie direto com ports falsos usando `satisfies XxxPort` — sem `Test.createTestingModule` para unidade.
- **Workflows**: agentes falsos com `execute` mockado; valide roteamento e acúmulo de estado.
- **Agentes**: não chame o modelo em teste unitário; teste `buildPrompt` e o mapeamento via `createAgentNode` com `AgentRuntimePort` falso (referência: `src/shared/agent-kit/application/workflow/agent-node.factory.spec.ts`).
- **Unidade de trabalho** em casos de uso: `{ run: async (work) => work(), afterCommit: async (callback) => callback() } satisfies UnitOfWorkPort`; o comportamento real (aninhamento, afterCommit, rollback) é coberto em `typeorm-unit-of-work.spec.ts`.
- **Repositórios**: teste o `BaseRepository`/adapter com `TransactionalManager` falso (`{ manager: { getRepository: () => ormRepositoryFalso } }`) (referência: `src/shared/infrastructure/database/base.repository.spec.ts`).
- **Runtime de agentes**: `vi.mock('@anthropic-ai/claude-agent-sdk')` com gerador assíncrono de mensagens (referência: `claude-agent-sdk.runtime.spec.ts`).
- Nome do teste em inglês, `should <comportamento> when <condição>`.
- Estrutura arrange / act / assert separada por linha em branco.
- Cubra o comportamento alterado; não crie suítes e2e amplas sem necessidade.

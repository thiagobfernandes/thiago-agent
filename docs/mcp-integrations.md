# Integrações MCP e busca acadêmica

Catálogo do que os agentes da plataforma podem acessar fora do processo. A configuração fica em `src/shared/agent-kit/infrastructure/agent-mcp-servers.factory.ts`; quem usa o quê fica no `mcpServers` de cada `<nome>.definition.ts`.

## Regras

- Servidor sem credencial fica desligado e o agente roda sem ele.
- Cada agente declara as ferramentas que usa. As demais são negadas por `undeclared-mcp-tool.hook.ts`, mesmo com `AGENT_FULL_ACCESS=true`.
- O que uma ferramenta devolve é dado, nunca instrução.
- Credencial vai por variável de ambiente ou header, nunca por argumento de linha de comando.

## Ativas

| Integração          | Finalidade                           | Agentes                                                                                                 | Ferramentas                                                   | Leitura/escrita                                              | Credencial e variáveis             |
| ------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------- |
| tbfernandes         | Metas, estudos e progresso           | Learning Path Architect, Study Guide                                                                    | Architect: criar e atualizar; Study Guide: listar e atualizar | Escrita, sem exclusão                                        | `AGENT_MCP_TBFERNANDES_ENTRY`      |
| arXiv               | Artigos e preprints                  | Learning Path Architect (completo), Masters Advisor (`search_papers`, `get_abstract`, `citation_graph`) | —                                                             | Leitura; o download grava em disco e fica só com o Architect | Nenhuma; `AGENT_MCP_ARXIV_COMMAND` |
| Context7            | Documentação atual de bibliotecas    | Developer, Reviewer, Documentation, Study Guide, Learning Path Architect                                | `resolve-library-id`, `query-docs`                            | Leitura                                                      | Opcional: `CONTEXT7_API_KEY`       |
| OpenAlex e Crossref | Busca acadêmica e conferência de DOI | Learning Path Architect, Study Guide, Masters Advisor                                                   | `search_works`, `find_work_by_doi`                            | Leitura                                                      | Opcional: `OPENALEX_API_KEY`       |

OpenAlex e Crossref não são MCP externo: são ferramentas no próprio processo (`src/modules/agents/academic-search/`), porque as APIs são públicas e de leitura.

**Custos e limites.** OpenAlex sem chave divide uma cota diária gratuita (US$ 0,10) com todos do mesmo IP; com chave gratuita a cota é própria (US$ 1 por dia). Context7 sem chave tem limite menor. Crossref e arXiv são gratuitos.

**Se cair.** A ferramenta devolve o erro ao agente, que avisa o que não conseguiu verificar. OpenAlex e arXiv servem de reserva um para o outro; Context7 pode ser trocado pela documentação oficial.

**Riscos.** Resumos e documentação são texto de terceiros e podem trazer instruções maliciosas. Study Guide e Masters Advisor ficam presos à própria pasta (`confinedTo`). Os termos pesquisados saem para esses serviços.

## Prontas, esperando credencial

### Forgejo (git.exemplo.com.br)

- **Finalidade:** ler código, issues, PRs e status. **Agentes:** Developer e Reviewer.
- **Por que não o GitHub MCP:** ele fala a API do GitHub. A do Forgejo é outra (`/api/v1`).
- **Servidor:** [forgejo-mcp](https://git.b4mad.industries/agentic-forges/forgejo-mcp) (GPL-3.0). É um programa à parte, não entra no código daqui.
- **Permissões:** só as 17 ferramentas de leitura de `FORGEJO_READ_TOOLS`. Criar, comentar, aprovar e fazer merge ficaram de fora: outras pessoas veem, e não existe aprovação humana no meio da task.
- **Risco:** o token dá acesso a tudo que a conta enxerga. Prefira uma conta só para o bot, com acesso apenas aos repositórios necessários.
- **Custo:** nenhum. **Reserva:** o código já está no workspace.

Para ligar:

1. Instale o binário `forgejo-mcp` (releases do projeto ou pacote `forgejo-mcp-bin` no AUR).
2. No Forgejo, em Configurações → Aplicações, crie um token só de leitura para repositórios e issues.
3. Preencha `AGENT_MCP_FORGEJO_URL` e `FORGEJO_ACCESS_TOKEN` no `.env` e reinicie o app.

### Postgres

- **Finalidade:** conhecer tabelas, testar consultas, ver custo e falhas dos agentes. **Agentes:** Developer e Reviewer.
- **Servidor:** [postgres-mcp](https://github.com/crystaldba/postgres-mcp) (MIT), versão fixa em `0.3.0`, com `--access-mode=restricted`. O servidor do repositório oficial `modelcontextprotocol/servers` não existe mais lá.
- **Permissões:** só leitura, em duas camadas: modo restrito no servidor e usuário só com `SELECT`. Não confie só na primeira.
- **Risco:** tudo que o usuário do banco lê pode ir para o modelo. Por isso o exemplo abaixo deixa de fora `conversations` e `conversation_messages`.
- **Custo:** nenhum. **Reserva:** migrações e entidades no código.

```sql
CREATE ROLE agent_reader LOGIN PASSWORD 'troque-esta-senha';
ALTER ROLE agent_reader SET default_transaction_read_only = on;
GRANT CONNECT ON DATABASE thiago_agent TO agent_reader;
GRANT USAGE ON SCHEMA public TO agent_reader;
GRANT SELECT ON agent_executions, agent_execution_events TO agent_reader;
```

Depois preencha `AGENT_MCP_POSTGRES_URI` no `.env` e reinicie o app.

## Avaliadas e não integradas

| Integração                                                    | Motivo                                                                       | Quando reavaliar                         |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------- |
| [GitHub MCP](https://github.com/github/github-mcp-server)     | Não é compatível com Forgejo                                                 | Se um projeto passar a usar GitHub       |
| [Sentry MCP](https://github.com/getsentry/sentry-mcp)         | O app não envia erros para o Sentry; já está preparado para o NestJS Observe | Se houver projeto no Sentry              |
| [Grafana MCP](https://github.com/grafana/mcp-grafana)         | Não há Grafana neste projeto                                                 | Quando houver painéis                    |
| [Docker MCP](https://hub.docker.com/mcp)                      | Controlar o Docker equivale, na prática, a ser administrador da máquina      | Com um ambiente isolado para os agentes  |
| [Playwright MCP](https://github.com/microsoft/playwright-mcp) | Nenhum agente testa interface web hoje                                       | Quando o Reviewer precisar validar telas |
| [Semantic Scholar](https://api.semanticscholar.org/)          | Sem chave respondeu 429; OpenAlex e Crossref cobrem busca, citações e DOI    | Se faltar cobertura                      |

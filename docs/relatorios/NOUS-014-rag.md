# NOUS-014 — Viabilidade de RAG para buscar ideias e documentos

Data: 2026-12-22 · Situação: **concluído; recomendação: não compensa agora, adiar com gatilho definido**

Escopo: pesquisa só de leitura. Nenhum código, configuração ou dado foi alterado. Nenhum `.env` foi aberto; as variáveis citadas vêm do `.env.example`. As buscas externas usaram só termos genéricos (nomes de bibliotecas, modelos e preços), sem código, caminhos internos ou conteúdo de ideias.

## 1. Como o NOUS guarda e consulta informação hoje

### 1.1 Infraestrutura

| Peça | O que vi | Onde |
|---|---|---|
| PostgreSQL | Imagem `postgres:17-alpine`, porta publicada só em `127.0.0.1:5432`, volume `postgres-data` | `docker-compose.yml` |
| Redis | Imagem `redis:7-alpine`, só em `127.0.0.1:6379`, sem volume | `docker-compose.yml` |
| Acesso ao banco | TypeORM (`typeorm` 1.1.4 e `pg` 8.23.1, conferidos em `node_modules`), `autoLoadEntities: true`, `synchronize` vindo de `DB_SYNCHRONIZE` (o `.env.example` traz `true`) | `src/shared/infrastructure/configuration/database.configuration.ts` |
| Convenção de persistência | ORM entity separada da entidade de domínio, conversão `fromModel`/`toModel` na ORM entity, adapters estendem `BaseRepository` | `.claude/rules/05-persistence.md` |
| Filas BullMQ | `task-execution` (job `execute-task`) e `integration-outbox` (jobs `dispatch` e varredura agendada) | `src/modules/tasks/infrastructure/queue/task-queue.constant.ts`, `src/shared/outbox/infrastructure/outbox-queue.constant.ts` |

O Postgres não tem nenhuma extensão vetorial configurada. Não encontrei `vector`, `embedding` nem `pgvector` em `src`, `docs` ou `docker-compose.yml`. A única citação está no roadmap (seção 4.3).

### 1.2 Tabelas com texto (ORM entities encontradas)

Tabelas com texto livre que poderiam ser indexadas: `conversation_messages.text`, `tasks.request` e `tasks.result`, e em `project_tasks` os campos `result_summary`, `blocked_reason` e os requisitos em `jsonb`. Também existem `agent_messages`, `task_activities`, `agent_executions` e outras (lista via `find src -name '*.orm-entity.ts'`).

**Não existe uma tabela de "ideias".** Procurei por `idea` e `ideia` em `src` e `docs`. Os únicos resultados são textos de prompt: o agente conversacional classifica "ideias" como conversa (`src/modules/agents/conversational/conversational.definition.ts`, linhas 49 e 66). As ideias ditas pelo WhatsApp ficam, portanto, misturadas em `conversation_messages`.

As **notas** do dono ficam fora do NOUS, na conta tbfernandes, acessada pelo MCP `tbfernandes` (`list_notes` com filtro `q` e `tag`, `get_note`, `create_note` etc.; ver `docs/tbfernandes-tools.md`). O servidor MCP é iniciado localmente (`node` + `AGENT_MCP_TBFERNANDES_ENTRY` em `src/shared/agent-kit/infrastructure/agent-mcp-servers.factory.ts`). O próprio documento diz que "a disponibilidade dos dados remotos continua pendente". **Não verifiquei** onde os dados da conta ficam guardados nem como funciona a busca `q` (palavra-chave ou outra coisa).

### 1.3 Documentos: duas pastas diferentes

O plano tratava `library/` como a pasta lida pelo módulo `knowledge`. A leitura do código mostrou que são **dois mecanismos diferentes**:

| Pasta | Volume medido | Como é consultada |
|---|---|---|
| `knowledge/` (`KNOWLEDGE_PATH=knowledge` no `.env.example`, valor padrão `'knowledge'` em `knowledge-environment.schema.ts`) | 21 arquivos, 88 KB, cerca de 8,6 mil palavras | **Por id, texto inteiro no prompt.** `KnowledgeMarkdownLibraryAdapter.findOneById` lê `<id>.md` ou `<id>/SKILL.md` e remove o frontmatter. Não usa cache de propósito. `FindKnowledgeByIdsUseCase` falha se faltar algum id. `LibraryAgentKnowledgeAdapter` liga isso ao `AgentKnowledgePort`, e `AgentContextComposerService.buildKnowledgeSections` monta os blocos `<knowledge id=…>` com os ids declarados em `definition.knowledge`. |
| `library/` (`agent-engineering`, `masters`) | 136 `.md`, 2,2 MB, cerca de 243 mil palavras (agent-engineering ≈ 213 mil palavras em 102 arquivos; masters ≈ 30 mil em 33) | **Por busca textual feita pelo agente.** `StudyGuideDefinition` e `MastersAdvisorDefinition` usam `confinedTo: 'library/…'` e `WORKSPACE_READ_TOOLS` (Read, Glob, Grep). O prompt manda começar pelo `sources/INDEX.md` e usar Grep. O conteúdo vem de `npm run library:sync` (`scripts/sync-library.mjs`) e os `sources/` ficam fora do Git (`.gitignore`, linha 22). |

O conteúdo de `library/` é material público (artigos da Anthropic, da LangChain e do Hugging Face, editais e páginas do PPGCC-CM). O `library/README.md` diz que as páginas de resultado com nomes de candidatos ficam de fora de propósito.

### 1.4 Resumo da consulta atual

- Conhecimento dos agentes: busca exata por id, sem busca semântica nem por palavra-chave.
- Biblioteca: Grep do agente, guiado por um índice. Funciona como uma "busca agêntica" sem vetores.
- Banco: consultas TypeORM por filtro e paginação (`BaseRepository.findMany`). Não vi busca textual (`tsvector`/`ILIKE`) nas partes lidas. **Não verifiquei** o restante dos repositórios.
- Notas: `list_notes` com `q` no tbfernandes, sem mecanismo confirmado.

## 2. Onde o RAG seria ligado

Pontos concretos, todos em arquivos abertos nesta tarefa:

1. **Novo contrato de busca no módulo `knowledge`.** `KnowledgeLibraryPort` (`src/modules/knowledge/domain/ports/knowledge-library.port.ts`) só tem `findOneById`. A forma limpa é um contrato novo, por exemplo `KnowledgeSearchPort.search(query, { collection, limit })`, com um caso de uso `SearchKnowledgeUseCase` ao lado de `find-knowledge-by-ids.use-case.ts`, exportado pelo `src/modules/knowledge/index.ts` e registrado no `knowledge.module.ts`. Isso não muda a porta atual. Os nomes são sugestões e ainda não existem.
2. **Entrega ao agente como ferramenta, e não no prompt fixo.** O `AgentContextComposerService.composeSystemPrompt` monta o prompt **antes** da execução, a partir de ids declarados, e não recebe a pergunta. Injetar trechos recuperados ali exigiria passar a consulta para o compositor e mudaria o contrato de `AgentKnowledgePort`. É mais simples e coerente com o desenho atual expor a busca como ferramenta: um `customTools` na definição do agente (já usado com `ACADEMIC_SEARCH_TOOLS` em `study-guide.definition.ts`) ou um servidor em `agent-mcp-servers.factory.ts`. O agente chamaria a busca quando o Grep não bastasse.
3. **Armazenamento dos vetores.** Uma tabela nova (por exemplo `knowledge_chunks`, com coluna `vector`) no Postgres existente, com ORM entity e adapter `BaseRepository` conforme `.claude/rules/05-persistence.md`. Como o TypeORM 1.1.4 instalado não foi conferido quanto ao suporte nativo ao tipo `vector`, considere a hipótese de que as consultas por similaridade precisem de SQL bruto parametrizado no adapter. Também seria necessária uma migration (já existe a pasta `src/modules/project-management/infrastructure/persistence/migrations`), porque `CREATE EXTENSION vector` não é criado pelo `synchronize`.
4. **Indexação.**
   - Para `library/`: ao fim de `scripts/sync-library.mjs`, que já refaz o `INDEX.md`, ou num comando separado `library:index`.
   - Para `conversation_messages` ou notas: uma fila BullMQ nova, no molde de `task-execution` e `integration-outbox`, disparada depois do commit.
   - Nenhuma das duas existe hoje.

## 3. Opções comparadas

Volume para estimar custo: cerca de 252 mil palavras (library + knowledge). Pela regra comum de cerca de 1,3 token por palavra em inglês, isso dá **algo em torno de 330 mil tokens**. É uma estimativa, não uma contagem. As mensagens do banco **não foram medidas**, porque não houve acesso ao banco.

| Critério | A. Local: pgvector + embeddings no Ollama | B. Externa: embeddings por API (OpenAI ou Voyage) + pgvector local | C. Externa gerenciada: banco vetorial em nuvem (ex.: Pinecone) |
|---|---|---|---|
| Onde roda | Postgres do compose + Ollama local | Vetores no Postgres local; o texto vai ao provedor para gerar o embedding, e cada pergunta também | Texto (ou metadados) e vetores ficam no serviço |
| **As ideias e documentos saem da máquina?** | **Não.** Tudo fica em `127.0.0.1` | **Sim.** O texto de cada trecho indexado e de cada consulta vai para a OpenAI ou a Voyage | **Sim.** Vai para o provedor de embeddings e para o banco vetorial |
| Requisitos de máquina | Já existe: 12 CPUs, 14 GB de RAM (cerca de 4 GB livres na medição), GPU RTX 4050 com 6141 MiB, Ollama 0.40.21 instalado (só com `qwen2.5:7b`). **Gargalo: 4,2 GB livres no disco `/`**, que também guarda Docker e modelos. `nomic-embed-text` usa 274 MB; `bge-m3`, 1,2 GB | Nenhum além do atual; só rede | Nenhum local além da rede |
| Dependências novas | Extensão pgvector (atual: 1.0.0, suporta Postgres 15+; imagem oficial `pgvector/pgvector:pg17` em Debian, ou `apk add postgresql-pgvector` sobre o `postgres:17-alpine`); modelo de embedding no Ollama; cliente HTTP para o Ollama (`fetch` nativo resolve); migration; tabela e índice HNSW (limite de 2.000 dimensões para `vector`) | pgvector como na A; conta e chave no provedor; variável nova, por exemplo `OPENAI_API_KEY` ou `VOYAGE_API_KEY` (só nomes; não existem no `.env.example` hoje) | SDK ou HTTP do serviço; variáveis novas, por exemplo `PINECONE_API_KEY` e o nome do índice; pipeline de sincronização |
| Custo | Zero de API. Custo de disco e de CPU/GPU durante a indexação. Latência por consulta **não medida** | Indexar cerca de 330 mil tokens: cerca de US$ 0,007 no `text-embedding-3-small` (US$ 0,02/1M) ou zero na Voyage (`voyage-4-lite` a US$ 0,02/1M, `voyage-4` a US$ 0,06/1M, com 200M tokens grátis por conta). Consultas: frações de centavo | **Custo não verificado** (não consultei a tabela de preços nem o plano gratuito atual) |
| Qualidade em português | `bge-m3` é multilíngue (mais de 100 idiomas, segundo a página do Ollama) e aceita 8K tokens; `nomic-embed-text` aparece com contexto de 2K na página do Ollama, e não verifiquei sua qualidade em português | Modelos comerciais bons em vários idiomas (conhecimento geral, **não medido** neste corpus) | Depende do embedding usado |
| Prós | Privacidade total; sem chave nova; reaproveita o Postgres e o Ollama que já existem; reversível (tabela e extensão isoladas) | Indexação rápida, sem carga local, qualidade alta, custo desprezível neste volume | Sem operar índice; escala grande |
| Contras | Disco quase cheio; trocar a imagem do Postgres exige cuidado com o volume `postgres-data`; o modelo e a extensão passam a ser mantidos aqui | Dados pessoais (conversas, ideias, notas) saem para terceiro, o que vai contra a regra de não levar dados para fora sem autorização; chave nova para guardar; dependência de rede | Tudo da B, mais um segundo serviço externo, um segundo lugar com os dados e sincronização para manter; exagero para cerca de 140 documentos |

Política de dados da opção B (OpenAI): segundo a página "Your data" da OpenAI, o que é enviado à API não é usado para treino desde 1º de março de 2023, a menos que haja opt-in, e os logs de abuso ficam guardados por até 30 dias. A retenção zero exige aprovação prévia. Para a Voyage, a página de preços não trata de treino nem de retenção: **não verificado**.

Leitura de privacidade: para `library/`, que é material público, a opção B não expõe nada sensível. Para ideias, conversas e notas, só a opção A mantém os dados na máquina.

## 4. A busca atual já basta?

- **knowledge/**: são 21 arquivos escolhidos por id e colocados inteiros no prompt (cerca de 8,6 mil palavras no total). Busca semântica não acrescenta nada: o agente já recebe o texto todo que declarou.
- **library/**: são cerca de 243 mil palavras, grandes demais para o prompt, mas o agente acha os trechos com índice + Grep. Isso falha com sinônimos e paráfrases, ou com perguntas em português sobre material em inglês. O prompt contorna isso mandando usar termos em inglês. **Não há medição** de perguntas que falharam; não encontrei nenhum registro disso nos arquivos lidos.
- **Ideias e conversas**: não existe hoje uma função de "buscar ideias". Antes de vetores, falta o mais básico: um lugar próprio para guardar ideias (ou usar as notas do tbfernandes) e uma busca por palavra-chave. O Postgres já oferece busca textual nativa (`tsvector`, com dicionário `portuguese`) sem nenhuma dependência nova. Isso vem da documentação geral do Postgres e não foi testado neste banco.
- O roadmap já trata do tema na **NOUS-029** ("Avaliar a necessidade de RAG e busca vetorial", `NOUS-Roadmap-Claude-Code.md`, linha 619). A condição de início é haver "exemplos recorrentes de decisões existentes e autorizadas que a recuperação atual não encontra", e o aceite diz: "Sem evidência de necessidade, registre a decisão de adiar."

## 5. Recomendação

**Não compensa implementar RAG agora.** Motivos:

1. Não há evidência de falha: nenhuma consulta registrada que a busca atual (id, índice + Grep, `list_notes q`) deixe de encontrar.
2. O volume é pequeno (cerca de 140 documentos, cerca de 330 mil tokens estimados). Índice + Grep e uma busca textual do Postgres cobrem a maior parte dos casos com custo zero.
3. As "ideias" nem têm um armazenamento próprio. RAG sobre `conversation_messages` indexaria conversa misturada, o que atrapalharia a precisão e exigiria filtragem por escopo antes da recuperação, como pede a NOUS-029.
4. A máquina está com 98% do disco ocupado (4,2 GB livres), o que deixa a opção local apertada sem uma limpeza antes.

**Se a medição da NOUS-029 mostrar necessidade, a opção indicada é a A (local: pgvector + `bge-m3` no Ollama).** Ela é a única que mantém ideias e conversas na máquina, reaproveita o Postgres e o Ollama que já existem e tem custo de API zero. A opção B fica aceitável **só para `library/`** (conteúdo público), se a indexação local se mostrar lenta. A opção C não se justifica neste volume.

## 6. Próximos passos (cartões sugeridos)

1. **Guardar ideias num lugar próprio**: decidir entre as notas do tbfernandes (já há `create_note`/`list_notes`) e uma tabela própria no NOUS. Hoje elas se perdem em `conversation_messages`.
2. **Conjunto de perguntas de teste** (passo 1 da NOUS-029): 20 a 30 perguntas sintéticas, com o documento esperado, paráfrases e perguntas em português sobre material em inglês. Medir com índice + Grep e registrar as falhas.
3. **Busca textual antes de vetores**: protótipo com `tsvector` (dicionário `portuguese`) nas ideias/notas, medido com o conjunto do passo 2.
4. **Só se os passos 2 e 3 mostrarem falhas recorrentes**: experimento isolado da opção A, que exige antes liberar cerca de 3 GB de disco; banco de teste separado e não o `postgres-data` atual; pgvector + `bge-m3`; medir presença da fonte certa entre os 5 primeiros resultados, latência e uso de disco; plano de reversão (`DROP EXTENSION` e remoção da tabela).
5. Registrar a decisão no cartão da NOUS-029 apontando para este relatório.

## 7. Fontes consultadas (acesso em 2026-12-22)

Locais: `docker-compose.yml`, `.env.example` (só nomes de variáveis e os valores de `KNOWLEDGE_PATH` e `DB_SYNCHRONIZE`), `src/shared/infrastructure/configuration/database.configuration.ts`, `.claude/rules/05-persistence.md`, `docs/arquitetura.md`, `docs/estado-arquitetura-nous.md`, `docs/tbfernandes-tools.md`, `src/modules/knowledge/**` (port, type, use case, adapter, schema, module, index), `src/modules/agents/knowledge/library-agent-knowledge.adapter.ts`, `src/shared/agent-kit/application/ports/agent-knowledge.port.ts`, `src/shared/agent-kit/application/services/agent-context-composer.service.ts`, `src/shared/agent-kit/infrastructure/agent-mcp-servers.factory.ts` (trechos), `src/modules/agents/study-guide/study-guide.definition.ts`, `src/modules/agents/masters-advisor/masters-advisor.definition.ts` (trechos), ORM entities de `tasks`, `conversation_messages` e `project_tasks` (colunas), constantes de fila, `library/README.md`, `library/masters/sources/INDEX.md` (início), `NOUS-Roadmap-Claude-Code.md` (NOUS-029). Máquina: `nproc`, `free`, `nvidia-smi`, `df`, `ollama list`, `docker images`.

Externas:

- pgvector, README (versão 1.0.0, Postgres 15+, imagem `pgvector/pgvector`, limite de dimensões do HNSW, `apk`): https://github.com/pgvector/pgvector
- Ollama, `nomic-embed-text` (274 MB, contexto de 2K): https://ollama.com/library/nomic-embed-text
- Ollama, `bge-m3` (1,2 GB, 567M, 8K, mais de 100 idiomas): https://ollama.com/library/bge-m3
- OpenAI, `text-embedding-3-small` (US$ 0,02/1M tokens): https://developers.openai.com/api/docs/models/text-embedding-3-small
- OpenAI, política de dados da API: https://developers.openai.com/api/docs/guides/your-data
- Voyage AI, preços (família voyage-4, 200M tokens grátis): https://docs.voyageai.com/docs/pricing
- Imagens comunitárias de Postgres 17 Alpine com pgvector (só para contexto, não recomendadas): https://hub.docker.com/r/mehyaa/postgres-pgvector

Não verificado: preço e plano gratuito do Pinecone; política de retenção da Voyage; suporte do TypeORM 1.1.4 ao tipo `vector`; latência e qualidade dos embeddings neste corpus; volume de `conversation_messages`; tamanho da imagem `pgvector/pgvector:pg17`.

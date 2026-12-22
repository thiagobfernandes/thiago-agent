# NOUS · Estudo de um novo especialista (RM-030) e saída da fase 8

**Decisão: adiar. Nenhum agente novo.** A condição de início do roadmap ("conjunto de tarefas recorrentes com lacuna mensurável") não foi comprovada:
- o banco real não foi lido;
- nenhuma execução real foi analisada nesta branch;
- cada classe de demanda conhecida já tem um dono no catálogo.

O estudo pode ser encerrado sem criar agente, como o roadmap permite.

## 1. Demandas conhecidas e quem atende

| Demanda | Quem atende hoje | Permissões | Lacuna conhecida |
|---|---|---|---|
| Código (feature, correção, revisão) | Supervisor → Developer → Reviewer → Documentation | escrita só no workspace aprovado; git do Reviewer só leitura | nenhuma medida; RM-021 e RM-023 atacam o retrabalho, sem dado real |
| Pesquisa técnica | perfil `ResearchDefinition` do Developer | só web e Context7; sem arquivos; `messages` e `attachments` fora do schema | nenhuma medida |
| Envio de texto aprovado | perfil `TextDeliveryDefinition` | sem ferramentas; envio pelo canal com o `WhatsAppRecipientAuthorizerService` | — |
| Estudo de engenharia de agentes | Study Guide | biblioteca confinada, sites oficiais, progresso só da meta da trilha | — |
| Mestrado | Masters Advisor | biblioteca confinada | — |
| Roadmap de estudos | Learning Path Architect | conta de estudos, sem excluir | — |
| Gestão de projetos e cartões | Atlas | sem código; mutações pelo outbox | — |
| Segunda opinião técnica | debate da RM-027 (desligado) | sem ferramentas | ganho ainda não medido (RM-028) |
| Atendimento comercial | ninguém, de propósito | — | sem demanda registrada; fora do caminho obrigatório |

## 2. Como comparar, quando houver demanda

A ordem é da opção mais simples para a mais cara. Passe à próxima só se a anterior não resolver.

| Opção | Quando basta | Custo e risco |
|---|---|---|
| 1. Serviço determinístico (código, sem modelo) | regra fechada, entrada estruturada (ex.: status, relatório, publicação) | menor custo; não alucina; exige teste |
| 2. Perfil de agente existente + skill sob demanda | mesmo papel e mesmas permissões, método novo | uma skill revisada no `skills.lock.json`; sem permissão nova |
| 3. Agente novo | ferramentas, conta ou permissões que nenhum perfil pode ter sem ampliar o de outro | definição, prompt, avaliação, conhecimento, custo de contexto (RM-022) e superfície de segurança |

Para cada opção, registre:
- demandas atendidas e frequência;
- critério de sucesso definido antes;
- dados necessários e de onde vêm (conta pessoal ou de trabalho);
- permissões mínimas;
- orçamento por execução;
- avaliação offline (dataset sintético, como em `evals/`);
- condição de desativação.

## 3. Evidência que o dono pode gerar

`npm run costs:report` (depois do `npm run build`) já mede, por agente, na janela pedida:
- execuções, falhas, custo conhecido, duração p50/p90 e turnos p90 (`AGENTS_SQL`);
- execuções que bateram no `maxTurns` (`TURN_LIMIT_SQL`);
- skills abertas por agente (`SKILLS_SQL`).

O relatório só lê o banco e não chama modelo.

**Limiar para reabrir o estudo:** um mesmo tipo de pedido acontece pelo menos 5 vezes num mês e, nesse tipo, ao menos 30% das execuções terminam em falha, `maxTurns`, revisão esgotada ou pergunta de esclarecimento repetida. Abaixo disso, a lacuna não justifica um agente. **Para revisão:** os números são ponto de partida, não medição.

## 4. Atendimento comercial

Se um dia houver demanda, ela deve ser atendida em duas etapas separadas.

1. **Pesquisa e rascunho.** O perfil de pesquisa já existe. O rascunho volta ao dono como texto. O schema da pesquisa não tem `messages` nem `attachments`, e `developer.agent.spec.ts` prova que eles saem do relatório.
2. **Envio.** Só por um pedido novo e explícito do dono, pelo perfil de envio de texto, com as regras do `WhatsAppRecipientAuthorizerService`:
   - só o dono manda para terceiros;
   - o número precisa existir no WhatsApp;
   - números protegidos são recusados.

Uma tarefa de pesquisa não autoriza contato externo, e a existência de um destinatário também não. Um agente comercial novo não acrescentaria nada a esses dois perfis sem uma demanda real que mostre o que falta.

## 5. O que mudaria na operação se um agente fosse criado

- Uma definição nova entra em `agent-capabilities.spec.ts`, `agent-knowledge-references.spec.ts` e `agent-context.footprint.spec.ts`, com teto de contexto.
- Entram também papel e conta no `routeAccount`, avaliação offline e o custo previsto em `medicao-custo.md`.
- É preciso uma variável para desligar (padrão desligado) e uma linha em `docs/mcp-integrations.md`, se houver integração.
- O runtime e a orquestração não mudam sem uma limitação concreta medida.

## 6. Saída da fase 8

| Extensão | Decisão | Justificativa |
|---|---|---|
| RAG e busca vetorial (RM-029) | adiada | a falha medida se resolve com a busca textual do Postgres (6/7 contra 4/7), sem serviço novo; só paráfrase sem palavra em comum pediria embeddings ([`estudo-rag.md`](estudo-rag.md)) |
| Novo especialista (RM-030) | adiado | sem demanda recorrente comprovada; catálogo cobre as classes conhecidas; limiar e método registrados |

Nenhuma extensão é pré-requisito do primeiro marco. **Pronto para revisão local; não pronto para ativação.**

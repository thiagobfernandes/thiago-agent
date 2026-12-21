# Trilha de Engenharia de Agentes

Trilha do aluno, para estudar e aplicar no NOUS (o projeto dele: plataforma de agentes com LangGraph, Claude Agent SDK e NestJS).

## Por onde começar

Context Course da Hugging Face e artigos de Engineering da Anthropic, em paralelo com o NOUS, mantendo uma documentação própria de arquitetura, decisões e experimentos.

## Etapas

Cada etapa termina quando o critério é cumprido, não quando a leitura acaba. As leituras estão em `sources/` (procure o título no `INDEX.md`).

### Etapa 1 — Fundamentos de Agent Engineering

- Assuntos: agentes, workflows, tool calling, ReAct, supervisor e subagentes.
- Leituras: Building effective agents; Writing effective tools for agents — with agents; Multi-agent; LangGraph overview.
- Aplicação: revisar a arquitetura atual do NOUS.
- Concluída quando: explicar de cabeça quando usar workflow em vez de agente e escrever uma página justificando (ou cortando) cada agente do NOUS.

### Etapa 2 — Context e Harness Engineering

- Assuntos: skills, rules, memória, contexto dinâmico, checkpoints, execução e permissões.
- Leituras: Effective context engineering for AI agents; Effective harnesses for long-running agents; What Are Agent Skills?; The Agentic Loop Deep Dive.
- Aplicação: construir o `.nous/` e evoluir o runtime.
- Concluída quando: uma execução do NOUS interrompida no meio conseguir continuar de onde parou.

### Etapa 3 — Evaluation e Observability

- Assuntos: testes para decisões, ferramentas, resultados e qualidade dos agentes.
- Leituras: Demystifying evals for AI agents; Quantifying infrastructure noise in agentic coding evals; Evaluating agents.
- Aplicação: medir se Developer e Reviewer estão realmente melhorando.
- Concluída quando: ter um conjunto de pelo menos 10 casos reais e comparar duas versões de um prompt com números.

### Etapa 4 — Production Agent Systems

- Assuntos: segurança, isolamento, filas, execução prolongada e recuperação de falhas.
- Leituras: Scaling Managed Agents : Decoupling the brain from the hands; How we contain Claude across products; Beyond permission prompts : making Claude Code more secure and autonomous.
- Aplicação: tornar o NOUS confiável para tarefas reais.
- Concluída quando: o Developer rodar isolado, sem acesso ao resto do computador, e uma falha provocada ser recuperada sozinha.

### Etapa 5 — RAG e sistemas de conhecimento

- Assuntos: embeddings, busca híbrida, reranking, recuperação e fontes.
- Leituras: Retrieval Augmented Generation (RAG) with Deep Agents; Build a semantic search engine with LangChain; Build a custom RAG agent with LangGraph.
- Aplicação: transformar a biblioteca de conhecimento em uma base pesquisável.
- Concluída quando: comparar a busca semântica com a busca por texto atual, nas mesmas perguntas, e decidir qual fica.

### Etapa 6 — Fine-tuning e Post-training

- Assuntos: dataset, traces, SFT, LoRA, distillation e RL.
- Leituras: Welcome to the Training Agents course; Anatomy of an agent trace; Evaluating agents.
- Aplicação: experimentar modelos especializados para tarefas do NOUS.
- Concluída quando: treinar um modelo pequeno com traces e medir contra a linha de base se valeu a pena.

## Áreas

1. **Agent Architecture**: como estruturar agentes, ferramentas, workflows, subagentes e comunicação.
2. **Harness Engineering**: runtime, execução, permissões, filesystem, sandbox, loops, checkpoints e recuperação de falhas.
3. **Context Engineering**: prompts, memória, skills, rules, RAG, recuperação de contexto e gerenciamento da janela.
4. **Evaluation & Observability**: datasets, benchmarks, tracing, LLM-as-a-judge, testes e métricas.
5. **MCP & Tool Engineering**: integrações, contratos de ferramentas, autenticação, segurança e execução.
6. **Model Training**: fine-tuning, SFT, LoRA, QLoRA, distillation e reinforcement learning.
7. **Production AI Systems**: escalabilidade, custos, latência, filas, isolamento, monitoramento e confiabilidade.

## Engenharia de agentes ou fine-tuning?

Engenharia de agentes melhora o sistema em volta do modelo. Fine-tuning modifica os parâmetros do modelo com treinamento adicional.

| Problema | Caminho provável |
|---|---|
| O agente não conhece os padrões do projeto | Context Engineering |
| O agente não usa bem as ferramentas | Harness e Tool Engineering |
| O agente esquece o andamento das tarefas | Memory e Persistence |
| O agente toma decisões inconsistentes | Evals, instruções e arquitetura |
| O modelo precisa aprender um formato ou comportamento específico | Fine-tuning |

Reduzir custo com um modelo menor também estava na lista original, sem um caminho definido.

## Perguntas que ele quer saber responder

Frameworks mudam, os fundamentos permanecem.

- Por que esse agente precisa existir?
- Quando deveria ser um workflow determinístico em vez de um agente?
- Como impedir que um agente execute uma ferramenta indevida?
- Como saber se uma alteração no prompt melhorou ou piorou o resultado?
- Como recuperar uma execução interrompida?
- Como evitar que o contexto fique enorme?
- Como descobrir qual parte do sistema está causando os erros?
- Quando usar RAG, quando usar fine-tuning e quando só melhorar o prompt?

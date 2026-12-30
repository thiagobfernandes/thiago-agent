# Token Optimization & Model Routing · Estudo: destilação e modelos especializados

Só estudo e planejamento. Nesta demanda nada é coletado para treino e nada é treinado.

## O caso de referência (Spotify, "Inside the Archive", 2026)

- Um modelo de fronteira gerou saídas de referência. Elas foram curadas num conjunto "ouro" revisado, e um modelo menor e mais rápido foi ajustado (fine-tuning) com esse conjunto.
- Depois veio DPO com avaliações humanas em teste A/B: um conjunto pequeno de preferências, mas muito bem curado. O modelo ajustado chegou à paridade de preferência com a referência.
- A avaliação foi por amostra (~165 mil de mais de 1 bilhão), com LLM como juiz em quatro dimensões, várias consultas pequenas por item em vez de um prompt grande e raciocínio antes da nota.
- Lição citada: "Prompting doesn't scale without evaluation."

## O que o NOUS já tem que serve de matéria-prima

| Sinal | Onde | Serve para |
|---|---|---|
| Plano aprovado pelo dono, por revisão | `plan_revisions` | Pares (pedido → plano aprovado) e preferências (revisão recusada × aprovada) |
| Revisão aprovada pelo Reviewer depois de retorno | `workflow_steps`, `reviewerReturns` | Pares de preferência (código antes × depois da correção) |
| Avaliação do Argos | módulo `argos` | Rótulo de qualidade independente |
| Intenção do James com o dataset sintético | `evals/datasets/james-intents.v1.json` | Classificação, o candidato mais simples |

## Técnicas e encaixe

| Técnica | O que é | Primeiro candidato no NOUS | Pré-requisito |
|---|---|---|---|
| Destilação por saídas | O modelo menor aprende com as saídas do maior | Classificação de intenção do James e do `TaskManager` | Dataset limpo, sem dado pessoal ou profissional |
| Fine-tuning supervisionado (SFT) | Ajuste com pares de entrada e saída | Resumo de conversa (`conversation-summarizer`) | Pares revisados |
| DPO | Ajuste com pares "preferido × rejeitado" | Planos do Atlas (revisão aprovada × recusada) | Volume mínimo de pares, juiz e revisão humana |
| Modelo local especializado | Modelo aberto rodando na máquina (Ollama) | Classificação e resumo, sem transmitir dados | Port de provedor (ADR-T12) e hardware |
| Avaliação humana e LLM como juiz | Notas por dimensão, por amostra | Bateria do `03-benchmark.md` | Critérios fechados antes |

## Restrições que valem para qualquer passo futuro

1. **Projeto profissional e confidencial nunca entra em dataset.** Só projetos pessoais, e com aprovação do dono por conjunto.
2. Conteúdo de conversa e de mensagem segue a regra 08: não sai do banco sem passar por anonimização revisada.
3. Treinar num provedor externo transmite dados: precisa de autorização escrita do dono, provedor por provedor.
4. O ganho é medido contra o modelo atual com a mesma bateria, contando também o custo de treino e de hospedagem.

## Roteiro sugerido (fora desta demanda)

1. Exportador só leitura de pares candidatos, com filtro de escopo e anonimização, gravado em `storage/datasets/` (fora do Git).
2. Classificação de intenção com modelo local contra o James no Haiku, pelo `agents:eval:james`.
3. Só se o passo 2 empatar em acerto: resumo e, depois, preferência de planos.

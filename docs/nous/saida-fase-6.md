# NOUS · Saída da fase 6 (RM-024 a RM-026): colaboração técnica durante o desenvolvimento

Branch `feat/roadmap-evolucao` (PR #8, rascunho, sobre o PR #7).

- A validação foi offline, com agentes falsos, dados sintéticos, diário em memória e repositórios em memória.
- Não foram usados o modelo real, o Postgres real, o Slack nem o Trello.
- Nada foi ativado.

**Resumo honesto:** o grafo já controla a conversa técnica:
- quem pode perguntar a quem;
- quantas vezes;
- o que acontece depois de uma queda;
- o que sai para fora.

Os testes provam o caminho com respostas montadas. Ainda falta ver se o modelo real usa `handoff`, `handoffAnswer` e `alternatives` como os prompts pedem. Esse comportamento não foi medido.

## 1. Testes offline

| Item | Saída da fase 5 | Agora |
|---|---|---|
| `npx vitest run` | 942 passam, 23 pulados, 1 pendente | **981 passam**, 23 pulados (integração sem `TEST_DATABASE_URL`), 1 pendente (C08) |
| Cenários (`test/scenarios`) | 112 atendidos, 1 pendente | 112 atendidos, 1 pendente (C08, fase 7) |
| Tabela de cenários (`cenarios.md`) | — | H01 a H05 atendidos; C32 refeito com a trilha real |
| `tsc`, `lint`, `build`, `skills:check` | ok, 8 skills | ok (0 avisos), 8 skills |

## 2. Reprodução do percurso 3 (anexo C)

Teste: `task-execution.workflow.spec.ts`, "saída da fase 6 (percurso 3)". Ele roda o workflow real com agentes falsos, a política de desenvolvimento aprovada e o diário em memória (o mesmo SQL de chave e resultado do `WorkflowJournal`).

| Passo | O que aconteceu | Prova no teste |
|---|---|---|
| 1. Pergunta do Developer | O Developer manda `handoff` ao Supervisor ("B-tree ou GIN?", evidência `src/a.ts`) | 1ª execução: `supervisor → developer → supervisor` |
| 2. Resposta do Supervisor | `decision`: "Use B-tree.", gravada no diário; o processo cai logo depois | `onStep` lança "processo caiu depois de gravar a resposta" |
| 3. Retomada | O Supervisor **não** roda de novo, e o Developer recebe a mesma resposta | `resumed.supervisor.execute` não chamado; 1ª chamada do Developer com `supervisorAnswer.answer = 'Use B-tree.'` |
| 4. Revisão | O Reviewer reprova ("faltou o teste do índice"), o Developer corrige, e o Reviewer aprova | `reviewRounds = 2`, `reviewVerdict.approved = true` |
| 5. Conclusão | Documentation e Finalizer rodam, e a mensagem final sai | `finalMessage` contém "Pronto" |

**Quem respondeu.** `technicalHandoffs` tem um único registro:
- `from: developer`, `to: supervisor`, `question: B-tree ou GIN?`;
- `status: answered`, `effect: developer_continues`;
- `answer: { outcome: decision, answer: Use B-tree., costUsd: 0.1 }`.

**O que mudou.** `developerReport.changedFiles = ['src/a.ts']`.

**Quantas chamadas.** São 9 no total: 3 antes da queda (Supervisor, Developer, Supervisor) e 6 depois (Developer, Reviewer, Developer, Reviewer, Documentation, Finalizer). Nenhuma consulta foi repetida, e nenhuma entrada do diário ficou pendente.

O passo 4 do percurso tem outro caso: o Reviewer sugere uma mudança que quebra teste, e o Developer registra a reprodução e uma alternativa. Esse caso está no C09 (RM-023, 6 testes). Se o Reviewer mantém o ponto, a divergência vira pergunta ao responsável. Se a resposta amplia o escopo, a execução para antes do Developer (H04).

## 3. Saídas dos canais simulados

Teste: `execute-task.use-case.spec.ts`, "discussão interna x decisão do dono". Ele roda o caso de uso com o workflow real e os agentes falsos.

| Caso | WhatsApp do dono | Registro da demanda |
|---|---|---|
| Dúvida resolvida pelo Supervisor | Nenhuma mensagem sobre a dúvida; 1 aviso de plano e a entrega final | `question` e `answer` com o evento real (pergunta, decisão, efeito) |
| Decisão que depende do dono | **Uma** mensagem com o problema e as opções ("Migrar agora: …", "Ficar com B-tree: …") | um `blocked`; o Developer roda uma vez só |

`project-management.spec.ts` (H05) cobre a publicação:
- pergunta e resposta sem decisão ficam no histórico interno;
- a decisão vai ao Slack e ao cartão uma vez, e o replay não publica de novo;
- em projeto confidencial, a decisão não vai ao canal nem ao cartão;
- duas dúvidas da mesma rodada viram eventos distintos.

## 4. Conversa cotidiana do James

A fase não mexeu no James nem no roteamento de conversa. Os cenários C01 (cumprimento), C02 (ideia) e C03 (consulta de andamento) continuam passando: nenhum Atlas, nenhuma demanda, nenhum job. A transferência técnica só existe dentro do `TaskExecutionWorkflow`, que roda depois de uma tarefa aprovada.

## 5. Limitações

- Agentes falsos: não se sabe com que frequência o modelo real pergunta, nem se respeita o formato.
- O diário em memória imita o SQL, mas a retomada não rodou com o Postgres nem com o BullMQ reais.
- Os canais foram simulados. A publicação real no Slack e no Trello depende do outbox, que não foi acionado.
- O custo por pergunta já é gravado, mas ainda não entra no relatório de custo (`costs:report`).
- As decisões "Para revisão" estão em [`decisoes.md`](decisoes.md) (RM-024 a RM-026).

## 6. Ativação e reversão

Não há variável nova. A transferência entra junto com o código e vale para tarefas novas e retomadas, porque a chave do diário continua igual.

Para reverter, faça o revert dos commits `2b0d65a`, `4547460` e `c461a7f`. O campo legado `technicalQuestion` continua aceito, então os prompts antigos voltam a funcionar como antes.

**Pronto para revisão local; não pronto para ativação** sem uma rodada real, acompanhada, numa tarefa pessoal pequena.

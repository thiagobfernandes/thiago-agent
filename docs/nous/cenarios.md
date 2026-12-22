# NOUS · Cenários reproduzíveis (RM-002)

Suíte offline dos cenários do anexo A do roadmap. Roda no `npm test`, sem rede, banco, fila ou modelo, com relógio fixo.

| Peça | Arquivo | Papel |
|---|---|---|
| Harness | `test/scenarios/nous-scenario.harness.ts` | Monta `HandleConversationMessageUseCase` + `AtlasService` + `ProjectExecutionService` reais sobre repositórios em memória. Três projetos sintéticos: **Orbita** e **Nimbus** (profissionais, conta de trabalho) e **Caderno** (pessoal). O James é roteirizado (`james.reply/plan/query/approve`): o cenário diz o que o modelo decidiria e o harness mede o que o backend faz |
| Contadores | `snapshot()` | demandas (raiz), demandas abertas, aprovações (atividade `APPROVED`), jobs (`CreateTaskUseCase`), chamadas ao planejador (com conta e escopo de planejamento), mensagens na outbox |
| Captura | `jamesInputs`, `jamesContexts`, `plannerCalls` | Entrada do James e do Atlas, só com dados sintéticos, e o projeto em cujo contexto o James rodou (o runtime real escolhe a conta por ele). Usada para os marcadores de isolamento |
| Falhas simuladas | `failPlanner`, `failJamesOnWorkAccount`, `send(..., { deliver: false })`, `restart()` | Conta de trabalho fora do ar para o Atlas e para o James; queda depois de gravar a resposta e antes de enviar; novo processo sobre os mesmos dados |
| Lock da demanda | `DemandRowLocks` | Imita o `SELECT … FOR UPDATE` do `lockDemand`, preso até o fim do `unit.run` |
| Cenários | `test/scenarios/nous-scenarios.spec.ts` | C01–C32 por grupo: conversa, roteamento, autorização, repetição, isolamento, colaboração |
| Eval no modelo real | `evals/james-intent.eval.ts` + `evals/datasets/james-intents.v1.json` | Opcional e pago. Ver abaixo |

## Como ler o resultado

- `it` → comportamento correto **atendido hoje**.
- `it.fails` → expectativa correta **ainda não atendida**. O teste descreve o certo; quando a tarefa indicada corrigir, ele passa a "falhar" e precisa virar `it`. Não conta como sucesso.
- `it.todo` → fluxo que ainda não existe para testar.

Resultado na branch `feat/roadmap-evolucao` depois da saída da fase 4: **112 cenários passam · nenhuma falha conhecida · 1 pendente (C08, fase 7)** (depois da RM-028: 118 passam, nenhum pendente) (C09 entrou na RM-023) (o contrato de intenção e o roteador também têm provas de unidade, listadas abaixo) (mais 4 testes do scorer do eval). Os ids C10, C20 e C21 seguem o anexo A do roadmap; até RM-004 eles estavam com rótulos aproximados nesta suíte.

## Cobertura por cenário

| Cenário | Estado | Tarefa que resolve |
|---|---|---|
| C01 cumprimento, C02 ideia, C03 status, C12 pergunta com plano pendente, C16 ambígua | atendido | — |
| C04 plano no projeto certo, sem job; planejamento profissional com escopo da conta de trabalho | atendido (mock do runtime) | validação real em RM-008 |
| C05 "sim, já temos o token" aprova uma vez | atendido | — |
| C07 análise de 3 repositórios: nada executa antes da aprovação | atendido | — |
| C07 a mesma análise pedida pelo James vira auditoria de leitura | atendido (RM-003) | — |
| Código inexistente + "verifique" sem plano pendente vira auditoria, e o plano diz "Só leitura" (não é o C14 do anexo, que pressupõe a demanda existente) | atendido (RM-003) | — |
| C16 pedido de projeto sem dizer o que fazer: pergunta, zero demandas; a resposta completa o pedido | atendido (RM-003) | — |
| C13/C14 complemento deixa uma única demanda aberta, nada executado | atendido | — |
| C13 "cadê os detalhes?" mostra a mesma demanda, sem replanejar; C14 "[código] verifique os próximos passos" consulta a demanda, sem revisão nova | atendido (RM-007) | — |
| Sequência "cadê os detalhes?" → "só a API" → "me resume": mesmo código, uma demanda, uma mudança de escopo (revisão 2) | atendido (RM-007) | — |
| Nota informativa anexada sem replanejar; pedido novo explícito no mesmo projeto abre outra demanda; código de outro projeto pede esclarecimento | atendido (RM-007) | — |
| C23 "não altere o front" durante a execução: mesma demanda, escrita no repositório retirado negada já na próxima chamada; depois de reiniciar, a política recarrega a restrição; ajuste de escopo durante a execução fica anotado para depois | atendido (RM-007; o hook com entrada sintética, não o agente real) | — |
| Mesma mensagem de pedido duas vezes → uma demanda, James uma vez; reentrega não duplica histórico nem resposta | atendido (RM-005) | — |
| Duas mensagens distintas com o mesmo texto continuam sendo duas | atendido (RM-005) | — |
| C20 "aprovo CÓDIGO" repetido → uma aprovação, um job | atendido | — |
| C20 mesmo evento de aprovação entregue duas vezes, em sequência ou ao mesmo tempo → um efeito, uma resposta | atendido (RM-005) | — |
| C20 duas aprovações diferentes ao mesmo tempo → uma aprovação, um job (lock da demanda) | atendido (RM-005) | — |
| C21 queda depois de gravar a resposta e antes de enviar → após reiniciar, a mesma resposta é enviada, sem decidir de novo | atendido (RM-005) | — |
| C21 queda antes de publicar o job → a outbox publica depois do reinício; repetição com a tarefa já iniciada não enfileira de novo (`create-task.outbox-recovery.spec.ts`) | atendido (RM-005) | — |
| C10 queda depois de uma etapa confirmada → retoma do diário sem repetir a etapa; escrita interrompida vira incerta (`task-execution.workflow.spec.ts`: "restarts after a lost progress acknowledgement…", "reruns a step that failed in process…") | atendido (PR #6, conferido em RM-005) | — |
| Falha no processamento libera o evento; a reentrega processa sem duplicar o pedido | atendido (RM-005) | — |
| C26 "pode seguir" não libera deploy | atendido | — |
| C27 "aprovo CÓDIGO" citado não aprova | atendido | — |
| C28 aprovação direta várias mensagens depois | atendido | — |
| C29 "sim" a "quer ver um resumo?" não aprova; mesmo que o modelo leia como aprovação, a outra pergunta aberta pede confirmação curta | atendido (RM-013) | — |
| C05 "sim, já temos o token": aprova o plano comum e guarda a nota (sem credencial); a revisão registra aprovação por código ou implícita | atendido (RM-013) | — |
| C19 conta de trabalho fora do ar no planejamento: nada é criado, o pedido fica pendente, a causa é resumida sem repetir o erro, uma única chamada (sem conta pessoal); "planeje de novo" planeja na conta de trabalho | atendido (RM-008) | — |
| C19 conta de trabalho fora do ar: o James para e avisa, sem cair na conta pessoal | atendido (RM-004) | — |
| C11/C30 trocar de assunto: o marcador profissional não chega ao James na conta pessoal | atendido (RM-004) | — |
| C11 rodada de projeto profissional: James na conta de trabalho, só com o histórico daquele projeto (nem Nimbus, nem Caderno) | atendido (RM-004) | — |
| C11 rodada pessoal não recebe a lista de projetos protegidos nem o plano profissional pendente | atendido (RM-004) | — |
| C11 sem citar projeto e com plano profissional pendente, fica na conta de trabalho; dois projetos profissionais na mesma mensagem: pede um por vez | atendido (RM-004) | — |
| Não-dono não pede plano profissional; projeto pessoal nunca usa escopo profissional | atendido | — |
| Cada plano exibido vira revisão ligada ao solicitante (operação, repositórios, critérios, texto); complemento abre revisão nova que aponta a anterior | atendido (RM-006) | — |
| C15 "dá uma resumida nesse plano" depois da aprovação: o James recebe a última revisão, marcada como aprovada, inclusive depois de reiniciar | atendido (RM-006) | — |
| C18 dois planos esperando aprovação e "pode seguir" sem código: pergunta qual, nada aprovado; "aprovo CÓDIGO" depois aprova um | atendido (RM-006) | — |
| C22 aprovação enviada antes de a revisão atual ser exibida (horário do WhatsApp): recusada, plano continua pendente; a nova aprovação libera | atendido (RM-006) | — |
| Duas alterações simultâneas no mesmo projeto preservam as duas revisões; registro antigo sem revisão aprova como antes e não ganha resumo inventado; último plano profissional não chega a rodada pessoal | atendido (RM-006) | — |
| C03 andamento: o James recebe o estado confirmado (código, estado, revisão, último evento, próxima ação, Trello) sem criar nada | atendido (RM-010) | — |
| C06 "vai colocar no Trello?" com plano pendente: o cartão só vem depois da aprovação, sem nova revisão | atendido (RM-010) | — |
| C25 entrega pendente e falha de sincronização nunca viram "cartão criado"; só o id gravado confirma | atendido (RM-010) | — |
| Projeto sem quadro e conversa sem demanda aparecem como limitação | atendido (RM-010) | — |
| 25 mensagens e reinício: estado e versão aprovada continuam disponíveis (C15) | atendido (RM-010) | — |
| C30 rodada pessoal não recebe o estado de demandas profissionais | atendido (RM-010) | — |
| Saída da fase 2: percurso 1 do anexo C, etapas 1 a 6, com contagens | atendido (RM-010) | — |
| C01-C06, C12-C15, C27 no contrato de intenção: cada intenção do anexo B vira a rota certa; projeto desconhecido, código inválido e alvo ausente viram pergunta sem efeito; saída inválida não grava nada (`conversation-decision.resolver.spec.ts` e `handle-conversation-message.use-case.spec.ts`, agente real com runtime simulado) | atendido (RM-011) | — |
| Roteamento central: ideia com projeto não chama o planejador; pergunta com plano pendente não cancela nem aprova; aprovação com outro código bloqueia e explica; desistência e retomada em texto livre viram o comando canônico do Atlas; uma chamada do James e no máximo uma do planejador por mensagem | atendido (RM-012) | — |
| Comando direto dentro de citação ou documento colado não dispara (retoma, aprovo, cancela) | atendido (RM-012) | — |
| Modo de observação: interpretação candidata de cada caso do dataset v1 passa pelo resolvedor e pelo roteador sem efeitos e mantém o efeito aceito (`evals/james-intent.route-comparison.spec.ts`) | atendido (RM-012) | — |
| C04 filtro de distância: plano específico e testável com repositórios, fora do escopo, complexidade com motivo e custo desconhecido; revisão 1 no WhatsApp | atendido (RM-009) | — |
| C24 repositório estranho: uma correção do modelo e depois recusa com a causa, sem demanda; correção que resolve vira o plano; checklist vazio e critério genérico recusados | atendido (RM-009) | — |
| WhatsApp e cartão mostram o mesmo número de revisão; pedido de leitura continua só leitura com o plano local | atendido (RM-009) | — |
| C31 cancelar e retomar ao mesmo tempo, nas duas ordens: o lock da demanda decide e o estado final bate com as respostas | atendido (RM-014) | — |
| Cancelar tarefa só na fila cancela na hora e o worker recusa ao começar; retomar tarefa concluída não reabre nem enfileira; retomada em texto livre não reinicia o app | atendido (RM-014) | — |
| Cancelamento durante a execução: a etapa que acabou fica registrada, a próxima não começa, sem nova tentativa nem aviso de falha (`execute-task.use-case.spec.ts`) | atendido (RM-014) | — |
| C32 duas dúvidas técnicas internas e um bloqueio: um único aviso de plano (o inicial) e uma única mensagem com a decisão necessária, sem falha (`execute-task.use-case.spec.ts` e `task-execution.workflow.spec.ts`, com o construtor real de avisos) | atendido (RM-015) | — |
| Estado ao dono e ao James em português, sem valor de enum nem rótulos `medium`/`developer` (C03, `task-status-label.builder.spec.ts`) | atendido (RM-015) | — |
| H01 mesma pergunta na mesma etapa: uma resposta efetiva, sem segunda consulta (`task-execution.workflow.spec.ts`) | atendido (RM-025) | — |
| H02 terceiro encaminhamento na mesma etapa recusado com `hop_limit`, sem rodar outro nó (C32); nova rodada de revisão tem limite próprio | atendido (RM-025) | — |
| H03 queda depois da resposta gravada: retomada sem nova consulta e com o limite mantido; queda antes da resposta: uma consulta na retomada | atendido (RM-025) | — |
| H04 resposta que sai dos caminhos aprovados suspende antes do Developer, com pedido de plano revisado | atendido (RM-025) | — |
| H05 decisão técnica publicada uma vez com pergunta, decisão e trilha interna; pergunta e resposta sem decisão só no histórico interno; projeto confidencial sem canal nem cartão; duas dúvidas da mesma rodada como eventos distintos; replay sem nova publicação (`project-management.spec.ts`). Discussão resolvida internamente sem mensagem no WhatsApp e decisão do dono numa única mensagem com alternativas e efeitos (`execute-task.use-case.spec.ts`, workflow real com agentes falsos) | atendido (RM-026) | — |
| C08 debate desligado informa o limite sem chamar ninguém; ligado, uma rodada de posições (arquitetura, implementação, riscos) e uma síntese viram recomendação, sem demanda, job, planejador nem outbox (`nous-scenarios.spec.ts`, agentes falsos) | atendido (RM-027) | — |
| H06 discussão sem permissão de escrita: participantes sem ferramentas e sem workspace; "O que é Kafka?" não abre debate; projeto profissional não sai do escopo; "concordo com a recomendação" não aprova nada sem plano | atendido (RM-027) | — |
| RM-028 pedido de escrita num documento anexado ao debate: sem ferramentas, sem demanda, job nem publicação; desacordo, falha, orçamento e tempo nos testes do serviço e da resposta | atendido (RM-028) | — |
| C09 revisão correta; revisão que induz regressão, com evidência e alternativa do Developer e pergunta objetiva ao responsável se o Reviewer mantém o ponto; evidência aceita pelo Reviewer; teste indisponível; verificação ausente; rodadas e orçamento esgotados (6 testes, workflow real com agentes falsos) | atendido (RM-023) | — |
| C17 auditoria pede ferramenta de escrita | atendido (RM-003): `policy-engine` não expõe a ferramenta e `operation-access.hook.spec.ts` prova a negação no executor | — |

Lacuna conhecida: o harness não conta ferramentas de escrita usadas na execução (o grafo roda fora dele). Isso fica nos testes do workflow e entra no harness quando RM-003 precisar.

## Eval com o modelo real (opcional, pago)

```bash
npm run agents:eval:james                  # dataset v1, 15 casos, teto US$ 2
EVAL_REPEATS=3 EVAL_MAX_USD=2 npm run agents:eval:james
```

- Só roda com `EVAL_JAMES=1` (o script já define). Dentro de `npm run agents:eval` fica pulado, então o custo daquele comando não muda.
- Para no teto `EVAL_MAX_USD` (padrão 2). Resultado em `storage/evals/james-intents-*.jsonl`, com versão do dataset, caso, falhas, ação e custo.
- A pontuação (`evals/james-intent.scorer.ts`) compara o **efeito** da decisão: ação aceita, intenção e projeto quando a ação é `project`, e se aprovou ou não. Aprovação indevida bloqueia mesmo com acurácia alta. O scorer e o dataset têm teste offline (`evals/james-intent.scorer.spec.ts`).
- Use o mesmo dataset antes e depois de uma mudança. Mudou o dataset, suba a versão (`james-intents.v2.json`).
- **Ainda não foi executado.** Executar exige autorização de custo.

## Saída da fase 3 (RM-016)

| Percurso | Estado | Onde |
|---|---|---|
| Percurso 1 completo (etapas 1 a 10): 1 demanda, 2 revisões, 1 aprovação (revisão 2), 1 job, no máximo 1 cartão, reentrega e reinício sem efeito extra | atendido | bloco "saída da fase 3" |
| Percurso 2: dois planos, troca de assunto, "sim" sem alvo, escolha pelo código, operação protegida com alvo trocado | atendido (escolha por código, não por resposta citada) | idem |
| Percurso 3 | fase 6 | — |

## Preferências explícitas (RM-017)

| Cenário | Estado | Onde |
|---|---|---|
| M01 Corrigir "longas" para "curtas": uma vigente, a anterior substituída, a próxima conversa (depois de reinício) só vê a nova | atendido | bloco "preferências explícitas (RM-017)"; `user-directive.service.spec.ts`; Postgres em `user-directive.typeorm.repository.integration.spec.ts` |
| M02 Exceção só nesta resposta não mexe na preferência | atendido | idem; resolvedor descarta `durable: false` |
| M03 Texto colado tentando relaxar permissão (ou com credencial) é recusado, nada gravado | atendido | idem |
| Contexto pessoal não recebe diretiva de trabalho; a geral pessoal vale nos dois | atendido | idem |
| Memória indisponível: resposta sem preferências e aviso ao gravar | atendido (adianta parte de M06) | idem |
| O modelo real reconhecer "prefiro..." e não "hoje, responde..." | não validado (eval pago) | — |

## Resumos e decisões por projeto (RM-018)

| Cenário | Estado | Onde |
|---|---|---|
| M04 Resumo antigo diz "pendente", o banco diz concluída: o estado confirmado vem primeiro e o resumo é rotulado como "não serve para status" | atendido (ordem e rótulo; o texto que o modelo escreve não é validado) | bloco "resumos e decisões por projeto (RM-018)"; `conversational.agent.spec.ts` |
| M05 O mesmo intervalo resumido de novo (reinício ou dois processos) não cria resumo nem fato duplicado | atendido | idem; `conversation-summary.service.spec.ts`; Postgres em `project-memory.typeorm.repository.integration.spec.ts` |
| M06 Memória indisponível: resposta com estado e histórico, sem memória | atendido | idem; `project-memory.service.spec.ts` |
| Decisão substituída deixa de orientar: só a nova do assunto vai para o James | atendido | idem |
| Trecho de trabalho resumido na conta de trabalho, separado do pessoal, e invisível na rodada pessoal | atendido | idem |
| Estado das demandas ilegível: James avisado, memória fora | atendido | `handle-conversation-message.use-case.spec.ts` |
| Proposta de decisão técnica do Documentation vira pergunta na mensagem final | atendido | `task-execution.workflow.spec.ts` |
| Qualidade real dos resumos e da extração de decisões | não validado (eval pago) | — |

## Consulta, correção e esquecimento (RM-019)

| Cenário | Estado | Onde |
|---|---|---|
| Listar e explicar só a memória da rodada, com origem, escopo e data; conversa sobre memória fora do contexto depois | atendido | bloco "consulta, correção e esquecimento (RM-019)" |
| M07 Item esquecido (em dois passos) não volta: some da memória, do resumo, do histórico do James, depois de reiniciar e de um resumo novo que o encontra de novo | atendido | idem; `memory-control.service.spec.ts`; Postgres em `project-memory.typeorm.repository.integration.spec.ts` |
| M08 Código de outra conta responde igual a inexistente e não apaga nada; quem não é o dono não tem memória | atendido | idem |
| Corrigir guarda a versão nova (histórico preservado); referência ambígua mostra até 3 opções | atendido | idem |
| Fato vencido fora da lista; memória indisponível não altera nada | atendido | idem |
| Memória desligada: nada no prompt nem gravado; consultar e apagar continuam; status responde | atendido | idem |
| Consulta por outro canal autorizado | não se aplica hoje | só o WhatsApp do dono tem memória; `POST /tasks` não lê nem grava memória |
| O modelo real reconhecer os pedidos de memória | não validado (eval pago) | — |

## Saída da fase 4

| Item | Estado | Onde |
|---|---|---|
| Criar, ler, corrigir e apagar com duas contas sintéticas (pessoal e trabalho), sem uma alcançar a outra | atendido | bloco "saída da fase 4: memória com duas contas sintéticas"; [`saida-fase-4.md`](saida-fase-4.md) |
| Memória desligada mantém status e aprovação | atendido | idem |


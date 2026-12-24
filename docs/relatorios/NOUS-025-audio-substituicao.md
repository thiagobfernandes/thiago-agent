# NOUS-025 — Cobertura das tarefas antigas de áudio pela transcrição nova

Data: 2026-12-22 · Situação: **parcial; nenhuma tarefa proposta para encerramento**

> **Atualização (NOUS-030).** Por decisão do dono, as NOUS-002, 003, 004, 005, 009, 010 e 029 foram encerradas como substituídas (status `canceled`), com o motivo "Substituída pela nova entrega de áudio (NOUS-030)" no histórico de cada uma. Os cartões foram arquivados no Trello, e nenhum foi excluído. A NOUS-006 não foi alterada. O encerramento foi feito pelo script [`scripts/nous-encerrar-audio.mjs`](../../scripts/nous-encerrar-audio.mjs) (`--dry-run` para conferir, `--apply` para aplicar, depois de `npm run build`). As propostas "Manter aberta" das seções 3 e 7 refletem o estado desta data e não valem mais.

> **Atualização (NOUS-031).** A transcrição foi ligada ao WhatsApp: o áudio recebido é transcrito localmente e o texto segue ao James, com aviso de falha ao remetente (ver README, seção "Áudios recebidos"). As seções 4 e 5 e as pendências P3, P5 e P7 descrevem o estado desta data. O teste com áudio real continua dependendo de instalar `whisper-cli` e o modelo.

> **Atualização (NOUS-033).** A validação na instância de teste ([`docs/validacao/nous-033-transcricao-audio.md`](../validacao/nous-033-transcricao-audio.md)) confirmou que a P7 continua aberta: `whisper-cli` e `ggml-small.bin` não estão na máquina, e o e2e com áudio real ficou pulado. O encaminhamento ao James e o aviso de falha passaram só nos testes automáticos.

Escopo: levantamento e relatório. Nenhum código, teste, quadro, roadmap ou configuração foi alterado. As NOUS-021 a 024 e a NOUS-006 não foram tocadas. Nenhum `.env` foi aberto. Nenhuma mensagem foi enviada pelo WhatsApp e nenhum áudio foi transcrito.

## 1. Resumo

- **A premissa do pedido não se confirmou no repositório.** O pedido diz que as NOUS-002, 003, 004, 005, 009 e 010 tratam de transcrição de áudio e que as NOUS-021 a 024 refizeram essa transcrição. O roadmap do repositório (`NOUS-Roadmap-Claude-Code.md`) não confirma nenhuma das duas afirmações.
- **O quadro do NOUS não foi lido.** Nesta execução não há acesso ao Trello nem ao banco. O motivo está registrado no `NOUS-011-bloqueios.md`. Por isso, o escopo abaixo vem só do roadmap.
- **A transcrição nova não está integrada ao fluxo.** O módulo `src/modules/transcription/` existe, mas não está commitado, não é importado por nenhum outro módulo e não recebe áudio do WhatsApp.
- **Os testes do módulo de transcrição falham.** 5 de 22 falham (detalhes na seção 4).
- **O teste com áudio real não foi feito.** Não há caminho de entrada de áudio, o `whisper-cli` não está instalado e o modelo não existe no caminho padrão.
- **Resultado:** nenhuma das seis tarefas tem cobertura comprovada. Todas ficam abertas, e os itens não cobertos viram pendência.

## 2. Divergências entre o pedido e o repositório

| # | O que o pedido afirma | O que encontrei | Fonte |
|---|---|---|---|
| D1 | NOUS-002, 003, 004, 005, 009 e 010 tratam da transcrição antiga | No roadmap, cada uma trata de outro tema: cenários de conversa (002), fallback para desenvolvimento (003), isolamento de contas (004), idempotência de entrada e efeitos (005), validação do plano (009), estado do James (010). Nenhuma menciona áudio. | `NOUS-Roadmap-Claude-Code.md`, linhas 167 a 303 |
| D2 | NOUS-021 a 024 refizeram a transcrição | No roadmap, são: modelo por complexidade (021), contexto fixo (022), verificação do Developer (023) e transferência técnica (024). Nenhuma menciona áudio. | `NOUS-Roadmap-Claude-Code.md`, linhas 487 a 551 |
| D3 | A tarefa desta entrega se chama "Encerrar as tarefas antigas de áudio" | No roadmap, a NOUS-025 é "Limitar ciclos e retomar conversas técnicas interrompidas". | `NOUS-Roadmap-Claude-Code.md`, linha 553 |
| D4 | O aceite cita "o aviso de falha definido na NOUS-024" | A NOUS-024 do roadmap trata de transferência técnica. Não define aviso de falha de áudio. No código, a única busca por aviso de falha de transcrição não encontrou nada fora do próprio módulo. | Roadmap; busca em `src/`, `knowledge/` e `docs/` |
| D5 | Os códigos do quadro são os de transcrição | Só há uma pista: um teste de conversa usa "NOUS-001 — Transcrição de áudio" como dado de exemplo. Isso é fixture, e não prova o conteúdo do quadro. O NOUS-011 já registrou que os códigos do roadmap e do banco podem não coincidir. | `src/modules/conversations/application/use-cases/handle-conversation-message.use-case.spec.ts`, linha 234; `docs/relatorios/NOUS-011-bloqueios.md` |

**Consequência.** Com o roadmap como única fonte, não há item de transcrição nas seis tarefas. Mesmo assim, o pedido mede cobertura contra o fluxo novo. Por isso, o relatório compara o escopo do roadmap com o que o código de transcrição faz. Se o quadro tiver outro escopo para esses códigos, a tabela da seção 3 precisa ser refeita com o texto do quadro.

## 3. Cobertura das seis tarefas antigas

Critério: só pode ser marcada como substituída a tarefa cujo escopo for transcrição antiga e que esteja coberta pelo fluxo novo. Nenhuma atende a esse critério.

| Tarefa | Escopo (roadmap) | Coberta pelo fluxo novo? | Tarefa que cobre | Pendências | Proposta |
|---|---|---|---|---|---|
| NOUS-002 | Cenários reproduzíveis de conversa e execução (C01 a C32) | Não. Não há relação com transcrição. | Nenhuma | Todo o escopo | Manter aberta |
| NOUS-003 | Remover fallback permissivo para `Development` | Não. Não há relação com transcrição. | Nenhuma | Todo o escopo. Depende da NOUS-002 (travada). | Manter aberta |
| NOUS-004 | Isolar contas antes da composição do contexto | Não. O módulo de transcrição não recebe conta nem projeto. | Nenhuma | Todo o escopo. Depende da NOUS-002 (travada). Quando o áudio for ligado ao James, o texto transcrito precisará passar por este isolamento. Isso é dependência futura, não cobertura. | Manter aberta |
| NOUS-005 | Entrada e efeitos repetíveis | Não. O módulo não tem deduplicação de entrega de áudio nem ID de evento. | Nenhuma | Todo o escopo. Depende das NOUS-003 e 004. | Manter aberta |
| NOUS-009 | Validar plano estruturado e critérios de aceite | Não. | Nenhuma | Todo o escopo. Depende das NOUS-007 e 008. | Manter aberta |
| NOUS-010 | Estado real e resumo consultável para o James | Não. | Nenhuma | Todo o escopo. Depende das NOUS-007 e 009 (009 travada). | Manter aberta |

**Dependências.** O pedido diz que 004 e 010 estão em "A fazer" e dependem de tarefas travadas. Isso bate com o roadmap: a 004 depende da 002, e a 010 depende da 009. Não proponho mudar essas dependências agora, porque nenhuma tarefa tem substituta. Quando o dono decidir o escopo real no quadro, as dependências devem ser revistas.

**Tarefas NOUS-021 a 024.** Nenhuma delas entrega transcrição, segundo o roadmap e o histórico do Git. Não há commit com transcrição, áudio ou whisper no histórico.

## 4. Estado do fluxo de transcrição nova (o que o código mostra)

| Verificação | Resultado | Evidência |
|---|---|---|
| Histórico do Git | Nenhum commit sobre transcrição, áudio ou whisper | `git log --all -i --grep="transcri\|audio\|áudio\|whisper"` retornou vazio |
| Situação do módulo | `src/modules/transcription/` está como não rastreado. Não foi commitado. | `git status` |
| Ligação com outros módulos | Nenhum módulo importa `TranscriptionModule` ou `TranscribeAudioUseCase`. Não está em `app.module.ts` nem em `conversations.module.ts`. | Busca em `src/` fora do próprio módulo |
| Entrada de áudio no WhatsApp | O mapeador de mensagens recebidas só lê texto (`conversation` ou `extendedTextMessage`). Não há tratamento de áudio recebido. | `whatsapp-baileys-message.mapper.ts`, linha 13 |
| Script de linha de comando | O CLI cita `npm run audio:transcribe`, mas esse script não existe no `package.json`. | `package.json`; `transcription.cli.ts` |
| Ferramentas locais | `whisper-cli` não encontrado no PATH. `ffmpeg` existe em `/usr/sbin/ffmpeg`. O modelo padrão `~/.local/share/whisper/ggml-small.bin` não existe. | Verificação de caminhos, sem instalar nada |
| Testes do módulo | `npx vitest run src/modules/transcription`: 1 arquivo passou; 1 falhou. Testes: 17 passaram e 5 falharam. | Saída do Vitest |

**Causa dos 5 testes que falham (observada, não corrigida).** O caso de uso registra os logs com `event: ''`. A especificação espera `LogEventEnum.AUDIO_TRANSCRIPTION_FINISHED` e `LogEventEnum.AUDIO_TRANSCRIPTION_FAILED`. Esses membros não existem em `src/shared/observability/logger/log-event.enum.ts`. Ou seja, o módulo está incompleto na parte de observabilidade. Esta entrega não corrige isso, porque o pedido proíbe recriar código de transcrição. Fica como pendência para uma tarefa própria.

## 5. Teste com áudio real pelo WhatsApp

**Resultado: não executado. Não verificado.** Não registrei horário de envio, porque nenhum envio foi feito.

Motivos, cada um suficiente por si:

1. O WhatsApp não entrega áudio recebido ao fluxo. Um áudio enviado ao James hoje não chega como texto. Também não há aviso de falha de áudio no código.
2. O `whisper-cli` e o modelo não estão instalados neste ambiente. Eu também não poderia transcrever um áudio localmente sem instalar dependências, o que o pedido não permite.
3. Nesta execução não há como enviar mensagem pelo WhatsApp como remetente de teste. O envio precisaria ser feito pelo dono.

Como o teste não foi feito, **nenhum encerramento foi proposto por esse motivo**. Não houve transcrição a registrar, e nada foi gravado em log.

## 6. Pendências

| ID | Pendência | Bloqueia | Quem resolve |
|---|---|---|---|
| P1 | Confirmar no quadro o texto real das NOUS-002 a 010 e 021 a 024. Se o escopo for de transcrição, refazer a tabela da seção 3. | Todos os encerramentos | Dono, com acesso ao quadro |
| P2 | Dizer qual código do quadro representa a transcrição (o teste cita "NOUS-001 — Transcrição de áudio") | Encerramento das seis | Dono |
| P3 | Commitar ou descartar `src/modules/transcription/` (ainda não rastreado) | Qualquer uso do fluxo novo | Dono |
| P4 | Corrigir os cinco testes falhos: adicionar os membros de `LogEventEnum` e usar o evento correto no caso de uso | Confiança no módulo | Tarefa de implementação própria |
| P5 | Ligar a recepção de áudio do WhatsApp à transcrição, com aviso de falha definido em tarefa real (a NOUS-024 do roadmap não define isso) | Teste com áudio real | Tarefa de implementação própria |
| P6 | Criar o script `audio:transcribe` ou corrigir a mensagem de uso do CLI | Uso manual | Tarefa de implementação própria |
| P7 | Instalar `whisper-cli` e o modelo no ambiente de teste | Teste com áudio real | Dono (instalação de dependência) |
| P8 | Ligar o áudio transcrito ao isolamento de contas (escopo da NOUS-004) antes de enviar ao James | Ativação segura | Depois da NOUS-004 |

## 7. Propostas de encerramento

**Nenhuma.** Nenhuma tarefa antiga tem cobertura comprovada, e nenhuma é de transcrição pura pelo roadmap. Todas as seis permanecem em "A fazer" até o dono confirmar P1 e P2.

Nada foi alterado no quadro, porque não há acesso a ele nesta execução. Também não alterei o `NOUS-Roadmap-Claude-Code.md`, porque o pedido não solicitou essa mudança.

## 8. Critérios de aceite

| Critério | Situação |
|---|---|
| Relatório diz, para cada uma das seis tarefas, se o escopo está coberto e por qual tarefa | Atendido: nenhuma coberta; a seção 3 registra isso |
| Áudio de teste pelo WhatsApp chega como texto ou gera o aviso de falha | **Não atendido**: teste não executado (seção 5) |
| Item antigo não coberto aparece como pendência, sem proposta de encerramento | Atendido: seção 6 e seção 7 |
| Cada encerramento proposto traz motivo e referência à tarefa nova | Não se aplica: nenhum encerramento proposto |
| Nenhuma tarefa antiga fica em "A fazer" dependendo de tarefa travada | Não verificado no quadro. Pelo roadmap, 004 depende da 002 e 010 depende da 009, ambas travadas. Mantidas abertas. |
| NOUS-021 a 024 e NOUS-006 não foram alteradas, e nenhum código de transcrição foi criado | Atendido. Só este arquivo foi criado. |
| Divergência entre o roadmap e a premissa registrada no relatório | Atendido: seção 2 |

## 9. Arquivos

- Criado: `docs/relatorios/NOUS-025-audio-substituicao.md`.
- Alterados: nenhum.

Há outras alterações não commitadas no repositório (`CLAUDE.md`, módulos de conversas, orquestração e outros). Elas não foram feitas nesta entrega e não foram revisadas aqui.

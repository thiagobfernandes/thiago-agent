# NOUS · Saída da fase 1 (RM-001 a RM-005)

Branch `feat/roadmap-evolucao` (PR #8, rascunho, sobre o PR #7). Tudo validado offline, com dados sintéticos; o SQL de `inbound_events` também num Postgres descartável. Nada foi ativado em produção.

## Linha de base

[linha-de-base.md](linha-de-base.md). Antes da fase: 586 testes, suíte não hermética (falhava sem `AGENT_WORKSPACE_PATH`), e2e vazio, nenhum cenário de ponta a ponta.

## Testes offline

| Item | Antes | Agora |
|---|---|---|
| `npm test` | 582/586 sem `.env` | 688 passam, 4 falhas conhecidas (`it.fails`), 11 pendentes, 4 pulados (integração com Postgres) |
| Cenários do anexo A (`test/scenarios`) | — | 35 atendidos, 4 falhas conhecidas, 11 pendentes ([cenarios.md](cenarios.md)) |
| `tsc`, `lint`, `build`, `skills:check` | ok | ok |

## As três garantias

| Garantia | Estado | Evidência |
|---|---|---|
| **Mensagem ambígua não amplia permissão** | **parcial** | Pedido sem operação clara pergunta e não cria demanda (C16); sem categoria vira auditoria de leitura (C07, C14); o executor nega escrita em leitura (C17); dois projetos profissionais na mesma mensagem não chamam o James. **Falta C29**: "sim" respondendo a outra pergunta do James aprova o plano pendente. O PR #7 piorou esse caso ao tirar a janela de aprovação. Correção prevista em RM-013 |
| **Evento repetido não amplia permissão** | atendida | Mesmo evento → um efeito e uma resposta, em sequência ou concorrente (C20); aprovações concorrentes → um job (lock da demanda); queda antes do envio ou da publicação → recupera sem repetir (C21); diário retoma sem repetir etapa (C10) |
| **Conta de trabalho fora não amplia permissão** | atendida (com ressalva de qualidade) | James em projeto profissional para e avisa, sem cair na conta pessoal (C19, James); execução técnica não tem fallback pessoal (`routeAccount`, Codex profissional separado). O Atlas cai para o plano **local** (sem conta pessoal), que é genérico: não amplia permissão, mas o plano é ruim (C19 do Atlas, RM-008) |

## Recomendação de ativação

Pelo critério do roadmap ("interrompa a ativação se faltar uma dessas garantias"): **não ativar em produção** o PR #7 nem este PR enquanto C29 não estiver resolvido. Há duas saídas:

1. Antecipar RM-013, que exige que a aprovação se refira ao plano.
2. Como paliativo, voltar a janela de aprovação que o PR #7 removeu.

O desenvolvimento segue para a fase 2 na ordem do roadmap. A ativação é decisão do dono.

Antes de qualquer deploy, também: criar `inbound_events` e `conversation_messages.context_project` se `DB_SYNCHRONIZE=false` em produção ([decisões](decisoes.md#rm-005)).

## Divergências registradas na fase

Ver [linha-de-base.md](linha-de-base.md) (divergências 1–9) e [decisoes.md](decisoes.md). As principais para o dono revisar:

- RM-004 substitui a escolha "o James do dono vê o histórico inteiro".
- Uma rodada sem citar projeto, com plano profissional pendente, fica na conta de trabalho.
- Importação de cartão vira desenvolvimento por padrão.
- As respostas da conversa ficam fora da outbox (o estado `replied` e o reenvio fazem esse papel).
- Os ids C10, C20 e C21 foram corrigidos para seguir o anexo A.

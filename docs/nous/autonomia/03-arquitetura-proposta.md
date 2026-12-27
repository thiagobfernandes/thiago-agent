# Desenho da solução

Continua o monólito modular, com Postgres e Redis. Entram dois módulos (`execution-health` e `argos`) e um registro de decisões dentro de `project-management`.

```mermaid
flowchart TB
  WA[WhatsApp] --> H[HandleConversationMessage]
  H -->|resposta a pergunta| HD[HumanDecisionService]
  H -->|consulta operacional| OQ[OperationalQueryService]
  H -->|resto| J[James]
  J -->|diagnostico_operacional| OQ
  J -->|resposta informativa| RR[ReplyReviewService]
  RR --> AR[ArgosService]
  OQ --> DG[ExecutionDiagnosticsService]
  HD --> PE[ProjectExecutionService]
  PE --> OB[(outbox)]
  OB --> Q[BullMQ]
  Q --> ET[ExecuteTaskUseCase]
  ET -->|entrega concluída| AR
  WD[Vigia, a cada 30 s] --> DB[(Postgres)]
  WD --> Q
  WD -->|recover ou aviso| OB
  DG --> DB
  DG --> Q
  AR --> RP{Provedor}
  RP --> R1[regras]
  RP --> R2[Claude]
  RP --> R3[Codex]
```

## Responsabilidades

| Peça | Faz | Não faz |
|---|---|---|
| `HumanDecisionService` | grava pergunta, casa resposta, garante uso único | interpretar resposta ambígua |
| `ExecutionWatchdogService` | classifica, recoloca na fila, avisa | matar, cancelar ou aprovar |
| `ExecutionDiagnosticsService` | monta o diagnóstico | chamar modelo |
| `ArgosService` | avalia, registra, limita gasto | agir sobre tarefas |
| `ReplyReviewService` | pede complemento ao James | aproveitar ação da rodada extra |

## Casos de uso

```mermaid
flowchart LR
  D((Dono)) --> U1[Responder decisão]
  D --> U2[Consultar diagnóstico]
  D --> U3[Consultar consumo]
  D --> U4[Ler relatório da madrugada]
  V((Vigia)) --> U5[Recuperar execução órfã]
  V --> U6[Avisar falta de avanço]
  G((Argos)) --> U7[Avaliar resposta]
  G --> U8[Avaliar entrega]
```

## Mensagem do dono

```mermaid
flowchart TD
  M[Mensagem] --> O{É o dono?}
  O -->|não| J[James só leitura]
  O -->|sim| Q{Responde pergunta aberta?}
  Q -->|uma só| R[Grava decisão e retoma]
  Q -->|mais de uma| P[Pergunta qual]
  Q -->|não| C{Consulta operacional?}
  C -->|sim| D[Resposta do banco]
  C -->|não| J2[James]
```

Alternativas avaliadas em [adr](adr.md).

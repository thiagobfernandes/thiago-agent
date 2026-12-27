# Argos

Revisor independente. **Desligado por padrão.** Devolve um parecer validado e registrado; não tem ferramentas nem age sobre tarefas.

| Modo | Efeito |
|---|---|
| `OFF` | nada |
| `SHADOW` | avalia em segundo plano e grava |
| `SUGGEST` | também avisa o dono quando uma entrega não fecha |
| `AUTO_REVIEW` | também pede até 2 complementos ao James antes de responder |

```mermaid
flowchart TD
  S[Resposta ou entrega] --> E{Isenta?}
  E -->|saudação, confirmação, autoria do Argos| X[Não avalia]
  E -->|não| K{Já avaliada?}
  K -->|sim| Y[Devolve o registro]
  K -->|não| R{Regra violada?}
  R -->|sim| V[Parecer sem modelo]
  R -->|não| P{Provedor, pessoal, dentro do limite, circuito fechado?}
  P -->|não| N[Parecer limitado: conteúdo não avaliado]
  P -->|sim| M[Modelo, com tempo limite]
  M --> C[Validação do domínio]
  V --> C
  N --> C
  C --> G[(argos_reviews)]
```

## Regras sem modelo

| Situação | Parecer |
|---|---|
| resposta diz que está rodando e o registro nega | `CONTRADICTORY` |
| pergunta de estado respondida sem nenhum fato | `INSUFFICIENT_EVIDENCE` |
| resposta nova igual à anterior | `NO_PROGRESS` |
| entrega com revisão reprovada | `NEEDS_REWORK` |
| arquivos alterados sem revisão | `INSUFFICIENT_EVIDENCE` |
| entrega parada em pergunta | `WAITING_HUMAN` |

Sem regra violada e sem modelo, o parecer é `SATISFIED` com confiança 0,5 e registra que o conteúdo não foi avaliado.

## Revisão automática

```mermaid
sequenceDiagram
  participant D as Dono
  participant J as James
  participant A as Argos
  D->>J: como está a ORB-045?
  J->>A: "está em andamento"
  A-->>J: contradiz o registro, refaça com fatos
  Note over J: rodada só de leitura, marcada como revisão interna
  J->>A: "nada rodando, ficou sem job"
  A-->>D: resposta liberada
```

Da rodada extra só o texto é aproveitado. Esgotados os complementos com contradição, o registro oficial vai junto da resposta.

## Limites

2 complementos; 6 revisões com modelo e US$ 0,25 por demanda; 50 revisões e US$ 1 por dia; 12 mil caracteres de entrada; 60 s; 3 falhas seguidas pausam o provedor por 10 min. A quantidade também limita provedor que não informa custo.
A saída não tem limite próprio de tokens além de `maxTurns` e do teto global do runtime.

## Quando ligar

Comece por `SHADOW` com `deterministic`, sem custo. Leia "últimas intervenções do Argos" por alguns dias antes de passar a `SUGGEST`. **O parecer por modelo real ainda não foi medido**: os testes usam dublê.

# Perguntas e respostas do dono

```mermaid
sequenceDiagram
  participant E as Execução 1
  participant P as ProjectExecutionService
  participant H as human_decisions
  participant D as Dono
  participant Q as Outbox e fila
  E->>P: parou com pergunta
  P->>H: pending, versão 1, opções A e B
  P-->>D: pergunta no WhatsApp
  D->>P: "Opção B"
  P->>H: claimAnswer (só se pending)
  H-->>P: aceita
  P->>Q: execução 2 com o histórico de decisões
  Q->>P: execução 2 começou
  P->>H: resumed
  D->>P: "Opção B" de novo
  P->>H: claimAnswer
  H-->>P: recusada, nada é criado
```

## Como a resposta encontra a pergunta

1. **Mensagem citada**: o texto citado contém a pergunta. Citação de pergunta antiga devolve a atual e não aplica nada.
2. **Código no texto**: `ORB-045: opção B`, `Aprovo ORB-045`.
3. **Resposta curta sem código**: vale se houver uma única pergunta possível. "Sim" e "pode prosseguir" exigem que ela seja a última mensagem da tela.
4. **Texto livre** ("altere somente o item 9"): segue para o James, que reconhece a intenção `answer`; o texto do dono é mantido palavra por palavra.

Mensagem terminada em `?` nunca é tratada como resposta.

## O que a execução nova recebe

Todas as perguntas e respostas da tarefa, inteiras e em ordem. Se a execução criada pela resposta ainda não começou, um complemento é somado a ela, sem criar outra.

Exemplos simulados (saída dos testes, com dados sintéticos):

```
Dono: Opção B
NOUS: ORB-045 destravada …

Dono: A            (duas tarefas esperando)
NOUS: Tem mais de uma pergunta esperando você e não quero adivinhar qual é. …
```

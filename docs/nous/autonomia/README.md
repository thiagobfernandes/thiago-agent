# Autonomia do NOUS: decisões, vigia, diagnóstico e Argos

O que mudou na branch `feat/autonomia-nous`. Os documentos descrevem o código que existe; o que ficou de fora está em [18-roadmap](18-roadmap.md) e [20-relatorio](20-relatorio-de-implementacao.md).

| Documento | Conteúdo |
|---|---|
| [01](01-diagnostico-atual.md) | Como era antes e os defeitos provados |
| [02](02-causa-raiz-nous-045.md) | Causa raiz da NOUS-045 |
| [03](03-arquitetura-proposta.md) | Desenho da solução (SDD) e diagramas |
| [04](04-requisitos-funcionais.md) / [05](05-requisitos-nao-funcionais.md) | Requisitos, critérios de aceite e rastreabilidade |
| [06](06-regras-de-negocio.md) | Regras de negócio |
| [07](07-maquina-de-estados.md) | Estados e condições |
| [08](08-human-in-the-loop.md) | Perguntas e respostas do dono |
| [09](09-checkpoints-recuperacao.md) / [10](10-heartbeat-watchdog.md) | Recuperação e vigia |
| [11](11-argos.md) / [12](12-provedores-ia.md) | Argos e provedores |
| [13](13-contexto-memoria-custos.md) | Contexto e custos |
| [14](14-modelo-de-dados.md) / [15](15-contratos-e-eventos.md) | Dados, contratos e eventos |
| [16](16-seguranca-e-permissoes.md) | Segurança e matriz de permissões |
| [17](17-estrategia-de-testes.md) | Testes |
| [19](19-runbook-operacional.md) | Configurar, atualizar, diagnosticar e voltar atrás |
| [adr](adr.md) | Decisões de arquitetura |
| [PROGRESSO](PROGRESSO.md) | Andamento da missão |

## No WhatsApp (só o dono, conversa individual)

| Mensagem | Resposta |
|---|---|
| `Mostrar diagnóstico da ORB-045`, `Por que essa tarefa está demorando?` | fatos, hipóteses, o que falta saber e linha do tempo |
| `agentes ativos` | quem roda, último avanço e sinal de vida |
| `decisões pendentes` | perguntas abertas |
| `tarefas sem progresso` | travadas ou sem avanço |
| `consumo de hoje`, `consumo da semana por modelo`, `quanto custou a ORB-045?` | tokens e custo estimado |
| `O que você resolveu sem minha intervenção?` | recuperações e revisões |
| `últimas intervenções do Argos` | revisões dos últimos 7 dias |
| `relatório da madrugada` | consolidado desde a meia-noite |

Essas respostas saem do banco e da fila, sem modelo. Pergunta em outras palavras vai ao James, que usa a ferramenta `diagnostico_operacional`.

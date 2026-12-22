# Roadmaps para o Atlas seguir

## Pedir para o Atlas gerar

> Atlas, monte um roadmap da transcrição de áudio no NOUS

O Atlas lê o projeto (tarefas, atividades, quadro e repositórios do projeto) e escreve o roadmap neste formato em `docs/roadmaps/<data>-<título>.md`. Para escolher o arquivo, acrescente `em docs/roadmaps/audio.md`.

- Ele só cria arquivo novo e nunca sobrescreve um roadmap que já existe. Um nome escolhido por você que já exista é recusado, e um nome gerado ganha sufixo (`-2`).
- Nada começa a rodar. Você recebe as fases no WhatsApp, revisa e edita o arquivo, e manda `Atlas, siga <arquivo>` quando quiser começar.
- No projeto profissional, ele usa a conta de trabalho. Tema sensível de projeto pessoal não vai para o modelo: escreva você o roadmap.
- O limite é de 8 fases, com até 12 itens cada e até 3 critérios por item.

## Seguir um roadmap

Você escreve o roadmap aqui (ou em qualquer `.md` do projeto) e manda no WhatsApp:

> Atlas, siga docs/roadmaps/meu-roadmap.md

Também vale "segue o roadmap docs/roadmaps/meu-roadmap.md da Orbita". Se não der para saber o projeto, o Atlas pergunta.

## Formato

```markdown
# Título do roadmap (opcional)

Texto livre de contexto. Não vira tarefa, mas o Developer lê o documento antes de cada item.

## Fase 1 — Nome da fase
- [ ] Primeiro item, uma entrega por linha
  - critério de aceite verificável (vira o aceite da tarefa)
  - outro critério
- [ ] Segundo item

## Fase 2 — Outra fase
- [ ] Item da fase 2
```

- Cada `## título` é uma fase, e cada `- [ ]` de primeiro nível é uma tarefa, na ordem do documento.
- As linhas recuadas logo abaixo do item viram os critérios de aceite. Sem elas, o aceite é "entregue como descrito, com build e testes passando".
- Item já marcado (`- [x]`) é pulado.
- Documento sem nenhum `##` vira uma fase só.
- Cada fase tem no máximo 12 itens abertos.

## O que acontece

1. O Atlas lê o documento sem chamar modelo e monta a primeira fase que ainda tem item aberto. Ela vira uma demanda com uma tarefa por item, cada uma dependendo da anterior.
2. Você recebe o plano da fase e aprova uma vez (`aprovo NOUS-0xx`).
3. As tarefas rodam uma por vez. Quando uma termina, o Atlas marca `- [x]` no documento e a próxima começa sozinha.
4. A execução para e espera você quando:
   - o agente precisa de uma decisão;
   - a revisão esgota;
   - a tarefa falha;
   - o orçamento estoura;
   - a ação é sensível (deploy, apagar, publicar), que continua pedindo aprovação específica.

   Você responde, `retoma NOUS-0xx` ou `cancela NOUS-0xx`.
5. No fim da fase, o Atlas manda o plano da próxima para aprovar. No fim do roadmap, avisa que acabou.

Só uma tarefa por projeto roda por vez. Uma demanda aprovada enquanto outra está rodando ou parada entra na fila e espera a vez.

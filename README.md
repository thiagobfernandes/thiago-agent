<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## NOUS e Atlas

Veja o [guia de gestão de projetos](docs/gestao-projetos.md) para cadastrar projetos, revisar a prévia do Trello e configurar aprovações, Slack e tbfernandes.

Consulte o [estado da arquitetura do NOUS](docs/estado-arquitetura-nous.md) para comparar as 25 seções do escopo com o código e as validações pendentes.

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Rodando com pm2

Em produção local o app roda em segundo plano pelo [pm2](https://pm2.keymetrics.io) (`ecosystem.config.cjs`, app `thiago-agent`, executa `dist/main.js` com restart automático se cair).

Migração inicial (uma vez só):

```bash
# 1. No terminal onde roda o `yarn start`, Ctrl+C e confira que o processo morreu.
# 2. Na raiz do projeto: compila e sobe pelo pm2 em ~3s
$ ./scripts/restart.sh --port 3000   # a porta do PORT; alternativa: npx pm2 start ecosystem.config.cjs
$ npx pm2 status
$ npx pm2 logs thiago-agent
```

Depois disso, basta pedir pelo WhatsApp ("reinicia aí"): o James responde, roda `scripts/restart.sh` e, se o build passar, o pm2 reinicia o app. Se o build falhar, o app não é reiniciado e o James manda o final do erro. Antes da migração (app fora do pm2) o restart é recusado de propósito, para não subir uma segunda instância.

### O que o `scripts/restart.sh` faz

Compila; se o build falhar, para com `Build falhou; o app NÃO foi reiniciado.` e o final do erro. Se passar, roda `pm2 startOrRestart <ecosystem> --only <instância>` e só imprime `OK: <instância> reiniciada, pid X, respondendo na porta P` quando há um único pid novo no pm2, ele é o único processo escutando na porta, responde HTTP em `127.0.0.1:<porta>` e continua vivo depois de 12s (não aprova crash loop). Senão imprime `FALHA: <motivo>` e o trecho novo de `storage/logs/app.error.log`.

| Opção | Padrão | Para quê |
|---|---|---|
| `--instance <nome>` | `thiago-agent` | app no pm2 |
| `--ecosystem <arquivo>` | `ecosystem.config.cjs` | ecosystem do pm2 |
| `--port <n>` | `PORT` do ambiente ou a porta do pid atual | porta conferida depois do restart (o script não muda a porta do app) |
| `--timeout <s>` | `90` | espera máxima para voltar a responder |
| `--detach` | ligado sozinho quando há `pm_id` (chamado pelo app) | compila, responde `Build ok; restart agendado.` e grava `OK`/`FALHA` em `storage/logs/restart.log` |
| `--skip-build` | desligado | reinicia sem compilar |

Códigos de saída: `0` OK (no modo desacoplado: build ok e restart agendado), `1` falha (build, porta ocupada por outro processo, não voltou a responder, caiu depois de subir ou restart já em andamento), `2` argumento inválido. Uma trava (`storage/logs/restart-<instância>.lock`) recusa uma segunda execução ao mesmo tempo, e o script nunca mata quem ocupa a porta: só avisa.

### Instância de teste do restart

Para testar o restart sem tocar na principal: cópia do código em `../thiago-agent-restart-test` (sem `.git`, arquivos de ambiente, sessão do WhatsApp, `storage` e `dist`), porta 3100, daemon pm2 próprio (`~/.pm2-thiago-agent-restart-test`), Postgres em 5433 e Redis em 6380 próprios (`docker-compose.restart-test.yml`) e WhatsApp, Trello, Slack e workers desligados (`ecosystem.restart-test.config.cjs`).

```bash
$ ./scripts/restart-test-instance.sh setup      # copia o código e sobe Postgres/Redis de teste
$ ./scripts/restart-test-instance.sh start      # primeira subida (build + restart.sh da cópia)
$ ./scripts/restart-test-instance.sh restart    # reinicia e confirma; aceita opções do restart.sh (ex: --skip-build)
$ ./scripts/restart-test-instance.sh status
$ ./scripts/restart-test-instance.sh teardown   # remove o app e o daemon pm2 de teste e os contêineres (com volume)
```

Depois de mudar o `restart.sh`, rode `setup` de novo para atualizar a cópia. O script recusa rodar com o `PM2_HOME` padrão, com o nome `thiago-agent` ou com a porta da principal. Para simular falha no boot: `RESTART_TEST_NODE_ENV=invalido ./scripts/restart-test-instance.sh restart --skip-build`. Resultado dos testes em `docs/validacao/nous-032-restart.md`.

A cada subida do processo (não a cada reconexão) o James avisa no WhatsApp que está on-line (`WHATSAPP_STARTUP_NOTIFY_PHONE`).

### Modo dev pelo WhatsApp

Com `AGENT_DEV_SESSIONS_ENABLED=true` e o app reiniciado, mande na conversa com o James:

- `abre sessão no contexty` (ou já com o pedido: `abre sessão no contexty: arruma o login`)
- depois é só conversar; o Claude pergunta, você responde com o número ou com texto
- `para` interrompe, `status da sessão` mostra o andamento, `fecha sessão` devolve a conversa ao James e `retoma sessão` volta de onde parou

O trabalho fica num ramo `dev/<id>`, numa worktree em `AGENT_TASK_WORKTREES_PATH`. Nada é enviado ou juntado ao ramo principal sozinho. `AGENT_DEV_SESSION_MODEL` e `AGENT_DEV_SESSION_MAX_BUDGET_USD` ajustam o modelo e o teto por rodada.

### Documentos recebidos

PDF, DOCX, TXT e MD de quem passa pela allowlist viram texto na própria máquina, com `pdftotext` (poppler) e `unzip`, que precisam estar instalados. Limites: 10 MB e 100 mil caracteres. Acima disso, ou em PDF só de imagem, arquivo corrompido ou tipo não aceito, o remetente recebe o motivo e o James não é chamado. O tempo de download usa `WHATSAPP_AUDIO_DOWNLOAD_TIMEOUT_MS`.

Plano de estudos: mande o arquivo com a legenda "passa pro Learning Path Architect" (ou mande o arquivo e peça na mensagem seguinte). O James propõe o que será criado e espera o "pode seguir". Depois da aprovação, o Learning Path Architect recebe o documento inteiro e registra metas, marcos, estudos, materiais e tarefas no tbfernandes. Rotina vira tarefas com data, porque o tbfernandes não tem tarefa recorrente. Documento que cita projeto protegido é recusado, e demanda de projeto com arquivo anexo ainda não vai ao Atlas.

### Áudios recebidos

Áudio de quem passa pela allowlist (nota de voz ou áudio encaminhado, inclusive em conversa temporária) é transcrito na própria máquina, com ffmpeg e whisper.cpp. O áudio não vai para nenhum serviço externo. O texto segue como se tivesse sido digitado e o James responde ao que foi falado. Mensagens de texto não mudam.

Para funcionar, instale o `whisper-cli` (whisper.cpp) e o ffmpeg e baixe o modelo `ggml-small.bin` no caminho de `WHISPER_MODEL_PATH`. Nada disso é instalado pelo projeto. Variáveis no `.env.example`:

- `FFMPEG_PATH`, `WHISPER_CLI_PATH`, `WHISPER_MODEL_PATH`, `AUDIO_TRANSCRIPTION_LANGUAGE` (padrão `pt`) e `AUDIO_TRANSCRIPTION_TIMEOUT_MS` (padrão 120000);
- `WHATSAPP_AUDIO_DOWNLOAD_TIMEOUT_MS` (padrão 60000): tempo máximo do download. Download travado é cancelado, e as mensagens seguintes não ficam presas;
- `WHATSAPP_AUDIO_MAX_BYTES` e `AUDIO_TRANSCRIPTION_MAX_BYTES` (padrão 16 MiB as duas). A primeira recusa o áudio antes do download, pelo tamanho que o WhatsApp informa. A segunda vale para o áudio já baixado. Mantenha as duas iguais.

Se não der para transcrever (ferramenta ou modelo ausente, áudio vazio, corrompido, grande demais, tempo esgotado ou falha no download), o remetente recebe "Não consegui transcrever seu áudio. Pode mandar de novo ou escrever em texto?", e o James não é chamado. O áudio é baixado em memória, e a conversão usa uma pasta temporária (`nous-audio-*`) que é apagada no fim, com sucesso ou com falha. Os logs `audio.transcription.finished` e `audio.transcription.failed` só levam metadados (tamanho, mimetype, duração e motivo da falha), nunca o áudio nem o texto transcrito.

O teste com áudio real (`test/transcription/transcribe-audio.e2e-spec.ts`, em `npm run test:e2e`) gera a fala com `espeak-ng` e fica pulado se faltar `whisper-cli`, o modelo, ffmpeg ou `espeak-ng`. Resultado da validação na instância de teste em `docs/validacao/nous-033-transcricao-audio.md`: a transcrição real e o envio pelo WhatsApp ainda não foram testados, por falta do `whisper-cli` e do modelo e porque a instância de teste roda com o WhatsApp desligado.

### Envio de PDF para outro contato

Por padrão o PDF pedido vai para quem pediu. O dono pode pedir que ele vá para outro contato (o Developer preenche `recipientPhone` no anexo), desde que:

- o solicitante seja o dono: `WHATSAPP_OWNER_PHONE` (só dígitos, com DDI e DDD; vazio = ninguém pode). O dono manda para qualquer número, sem lista;
- o número exista no WhatsApp: as duas formas, com e sem o 9 (`554494449621` = `5544994449621`), são consultadas com `onWhatsApp` e vale o JID confirmado.

Se o `recipientPhone` for o próprio solicitante (com ou sem o 9), o arquivo volta ao chat dele, como num envio normal. Pedidos de outras pessoas para terceiros são recusados: se o destino estiver em `WHATSAPP_PROTECTED_PHONES` (só dígitos, separados por vírgula; o dono entra sempre) o motivo é "protegido", senão "só o dono pode pedir". A restrição de protegidos não vale para o dono. Se o número do solicitante não puder ser resolvido (LID sem mapeamento), ele é tratado como não-dono.

Se alguma checagem falhar, nada é enviado: o log registra `whatsapp.document.recipient_rejected` (só o motivo e os 4 últimos dígitos) e o solicitante recebe um aviso em texto. A task não falha.

Mensagens de texto a outro número seguem as mesmas regras. Quando o dono pede para mandar um texto a outro número, o Developer devolve `messages` (`{ recipientPhone, text }`) e, depois da mensagem final e antes dos anexos, cada texto é enviado em ordem pelo `SendWhatsAppMessageUseCase` com `recipientPhone`. Número internacional (ex: `351912345678`) funciona sem a regra do 9. A recusa vai no warn `whatsapp.message.recipient_rejected` e a falha de envio no log `task.message.failed`, sem derrubar a task.

Logs ficam em `storage/logs/` (`app.out.log`, `app.error.log`, `build.log`, `restart.log`).

Opcional, para voltar sozinho depois de reiniciar a máquina:

```bash
$ npx pm2 save
$ npx pm2 startup   # imprime um comando com sudo para colar no terminal
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

This project is already instrumented. To connect it, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It writes the app key and secret into `.env` and makes every `nest start` script (`start`, `start:dev`, `start:debug`) load it. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand: create an application and an API key at [observe.nestjs.com](https://observe.nestjs.com), and set the pair as `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment the app runs in.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

## Troca automática para o Codex

O worker consulta a cota do Claude antes de enviar o pedido. Se o Claude recusar por cota antes de usar ferramentas, o worker chama `codex app-server --stdio` pelo PATH do serviço e usa o login local do Codex. A próxima tarefa consulta o Claude novamente. Uma rejeição depois do uso de ferramenta encerra a tentativa para evitar repetir alterações.

Para tarefas pessoais, confira `codex login status` como o usuário do worker. O modelo padrão é o do Codex e pode ser definido em `AGENT_CODEX_MODEL`. Para tarefas de trabalho, indique em `AGENT_WORK_CODEX_HOME` um diretório de login separado, autenticado com a conta de trabalho. Cada tentativa fica registrada pelo provedor. O Codex informa tokens, mas não custo em dólares. Um orçamento obrigatório em `AGENT_MAX_BUDGET_USD` impede a troca.

A integração usa o protocolo local do Codex CLI 0.174.0. O worker expõe as ferramentas do papel, as skills declaradas e os MCPs configurados para aquele agente. Buscas locais usam `rg` e os scripts npm declarados rodam com `bwrap` no Linux. Agentes com git liberado (o Reviewer) recebem a ferramenta `GitCommand`, que aceita só `git diff`, `git status` e `git log` exatos, no `bwrap` com o workspace só leitura. O Codex só edita arquivos dentro do workspace do agente. Arquivos de segredo (`.env` menos `.env.example`, chaves, tokens, `.whatsapp-auth` etc., mesma lista do `secret-file.hook.ts`) não podem ser lidos, escritos nem editados e somem dos resultados de busca. Uma sessão Claude retomada precisa terminar no Claude. Sessões iniciadas pelo Codex recebem o prefixo `codex:`.

Em PostgreSQL existente com `DB_SYNCHRONIZE=false`, aplique `ALTER TYPE agent_executions_provider_enum ADD VALUE IF NOT EXISTS 'codex'` antes de reiniciar o worker.

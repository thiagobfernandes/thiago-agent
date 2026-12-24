# NOUS-032: restart confiável e validado numa instância de teste

Data dos testes: 2026-12-23, das 00:49 às 00:56 (horário local).

## 1. O que falhava no restart de antes

Fonte: `scripts/restart.sh` antes desta mudança e o final de `storage/logs/restart.log` da principal (7 restarts agendados, o último em 2026-12-21 15:25).

1. **Dava sucesso sem confirmar.** Depois do build, o script agendava `pm2 startOrRestart` em segundo plano, imprimia `Build ok; restart agendado.` e saía com 0 antes de o pm2 agir. Ninguém conferia se o app tinha voltado a responder. O único registro era a tabela do pm2 no `restart.log`, tirada com uptime de 0s: um `✓` do pm2 não garante que o app ficou de pé.
2. **Só servia para a principal.** `APP_NAME=thiago-agent`, o ecosystem e a porta eram fixos, então não dava para mirar outra instância.
3. **Crash loop passava em silêncio.** Se o app caísse no boot (porta em uso, ambiente inválido), o pm2 tentava até `max_restarts: 10` e ninguém era avisado.
4. **Sem trava.** Duas execuções ao mesmo tempo disparavam dois `startOrRestart`.
5. **Não olhava a porta.** Um processo fora do pm2 ocupando a porta só aparecia como `EADDRINUSE` no log do app.

Também observado durante a validação: hoje a principal **não está rodando pelo pm2**. O processo que escuta na porta 3000 (pid 629651) foi aberto por `nest start`, e `npx pm2 pid thiago-agent` no daemon padrão volta vazio. Nesse estado o restart pelo WhatsApp é recusado de propósito, porque não há `pm_id`. Não sei se isso foi o que o dono percebeu, já que não recebi o sintoma exato. Para voltar ao pm2, siga a "Migração inicial" do README, com `--port 3000`.

## 2. Correção

`scripts/restart.sh` mantém o build antes do restart, a mensagem `Build falhou; o app NÃO foi reiniciado.` e a execução desacoplada (setsid/nohup) quando quem chama é o app. O que mudou:

- aceita `--instance`, `--ecosystem`, `--port`, `--timeout`, `--detach` e `--skip-build`. Argumento inválido sai com código 2;
- usa uma trava `flock` por instância (`storage/logs/restart-<instância>.lock`). No modo desacoplado o filho herda a trava;
- antes do restart, confere se a porta está ocupada por um processo que não é o pid atual da instância. Nesse caso dá `FALHA` com o pid e o comando do ocupante, sem matar nada;
- depois de `pm2 startOrRestart <ecosystem> --only <instância>`, espera até o timeout por estas condições: um único pid no pm2, diferente do anterior, sendo o único listener da porta e respondendo HTTP. Em seguida espera 12s, mais que o `min_uptime`, e confere se o mesmo pid continua vivo;
- termina com `OK: ...` e código 0, ou com `FALHA: <motivo>` e código 1, junto com o trecho do `app.error.log` gravado desde o restart;
- tira `PORT` e as variáveis do pm2 do ambiente antes de chamar o pm2. Com `startOrRestart` sobre um ecosystem, o pm2 junta o ambiente do CLI ao do app (`updateEnv = true` em `node_modules/pm2/lib/API.js`, pm2 7.1.4);
- quando há `pm_id` no ambiente (chamado pelo app) ou com `--detach`, responde `Build ok; restart agendado.` e o filho grava `OK`/`FALHA` com data em `storage/logs/restart.log`. O `application-restart-script.adapter.ts` não mudou.

## 3. Isolamento da instância de teste

| Recurso                | Principal                 | Teste                                                                                                                                                                       |
| ---------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Código                 | repositório               | cópia em `../thiago-agent-restart-test` (rsync sem `.git`, arquivos de ambiente, `.whatsapp-auth*`, `storage`, `dist`, `models` e `*.local.json`; `node_modules` é symlink) |
| Ambiente               | arquivo de ambiente local | nenhum: tudo vem de `ecosystem.restart-test.config.cjs`, com valores falsos                                                                                                 |
| Porta                  | 3000                      | 3100                                                                                                                                                                        |
| pm2                    | daemon padrão (`~/.pm2`)  | `PM2_HOME=~/.pm2-thiago-agent-restart-test`                                                                                                                                 |
| Postgres               | 127.0.0.1:5432            | 127.0.0.1:5433, banco `thiago_agent_restart_test` (`docker compose -p thiago-agent-restart-test`)                                                                           |
| Redis (BullMQ)         | 127.0.0.1:6379            | 127.0.0.1:6380, para não consumir as filas da principal                                                                                                                     |
| WhatsApp               | ligado                    | `WHATSAPP_ENABLED=false`, `WHATSAPP_AUTH_PATH=.whatsapp-auth-restart-test`                                                                                                  |
| Trello, Slack, workers | conforme configuração     | `TRELLO_ENABLED`, `SLACK_ENABLED`, `OUTBOX_WORKER_ENABLED`, `TBFERNANDES_SYNC_ENABLED`, daily, relatório semanal, alertas e debate em `false`                               |

Conferido no processo de teste, olhando só estas chaves do ambiente: `PORT=3100`, `DB_PORT=5433`, `DB_NAME=thiago_agent_restart_test`, `REDIS_PORT=6380`, `WHATSAPP_ENABLED=false`, `WHATSAPP_AUTH_PATH=.whatsapp-auth-restart-test`, `TRELLO_ENABLED=false`, `SLACK_ENABLED=false`, `PM2_HOME=~/.pm2-thiago-agent-restart-test`, cwd na cópia. A cópia não tem `.git` nem sessão do WhatsApp; o único arquivo de ambiente nela é o `.env.example`.

`scripts/restart-test-instance.sh` se recusa a rodar com o `PM2_HOME` padrão, com o nome `thiago-agent`, com a porta 3000 ou a porta da principal no pm2, ou com a cópia dentro do repositório.

## 4. Cenários e resultados

Todos na cópia, com `PM2_HOME` de teste e `--instance thiago-agent-restart-test --ecosystem ecosystem.restart-test.config.cjs --port 3100`.

| #   | Cenário                                                                                                 | Saída        | Resultado                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Primeira subida (`restart-test-instance.sh start`, com build)                                           | 0            | `OK: ... pid 788467, respondendo na porta 3100 (HTTP 404)` em ~21s                                                                                                                                                                                                            |
| 1   | Restart normal, com build                                                                               | 0            | `OK: ... pid 789468 (antes 788467)`. `ss -ltnp` mostra só o pid 789468 na 3100, que é o mesmo de `pm2 pid`                                                                                                                                                                    |
| 2a  | Duas vezes seguidas                                                                                     | 0 e 0        | pids 790032 e depois 790535. No fim há um pid no pm2 e um listener, e nenhum dos pids antigos (788467, 789468, 790032, 790535) continua vivo                                                                                                                                  |
| 2b  | Duas em paralelo                                                                                        | B: 1, A: 0   | B: `FALHA: restart de thiago-agent-restart-test já em andamento (trava ...); nada foi feito.` A: `OK ... pid 791159`. Uma entrada no `pm2 ls`                                                                                                                                 |
| 3   | `RESTART_TEST_NODE_ENV=invalido`, `--timeout 30`                                                        | 1            | `FALHA: ... não voltou a responder na porta 3100 em 30s (último estado: pid ... não está escutando na porta 3100 (subindo ou caindo no boot))` + `Error: Invalid environment: "NODE_ENV" must be one of [development, test, production]`. Nenhum `OK`                         |
| 4   | Porta ocupada (app de teste parado, `python3 -m http.server 3100`)                                      | 1            | `FALHA: porta 3100 ocupada por outro processo (pid 797257 python3 -m http.server 3100 --bind 127.0.0.1); nada foi reiniciado`                                                                                                                                                 |
| 5   | Build quebrado (erro de sintaxe em `src/main.ts` da cópia, desfeito depois)                             | 1            | `Build falhou; o app NÃO foi reiniciado.` + `TS1109: Expression expected.` O app seguiu no pid 797358                                                                                                                                                                         |
| 6a  | `--detach`                                                                                              | 0 em ~6s     | `Build ok; restart agendado.`. No `restart.log` da cópia: `restart ... agendado (porta 3100)` às 00:54:44 e `OK: ... pid 798504 (antes 797358)` às 00:55:00                                                                                                                   |
| 6b  | Como o app chama: `pm_id`, `name` e `PORT=3100` no ambiente, sem `--detach`                             | 0            | Entrou sozinho no modo desacoplado: `Build ok; restart agendado.`, depois `OK: ... pid 800008 (antes 798504)` no `restart.log`                                                                                                                                                |
| 6c  | `pm_id` presente e sem argumentos (instância padrão `thiago-agent`), na cópia com o `PM2_HOME` de teste | 0 (agendado) | O filho registrou `FALHA: porta 3100 ocupada por outro processo (pid 798504 ...); nada foi reiniciado`, e nada foi criado no daemon de teste além do app de teste. Este cenário rodou por engano meu e mostrou que a pré-checagem da porta impede subir uma segunda instância |
| 7   | Argumento inválido (`--bogus`, `--port abc`)                                                            | 2            | `Argumento inválido: ...` + uso                                                                                                                                                                                                                                               |

Depois dos cenários 3 a 5, um restart normal voltou a dar `OK`, com código 0.

`npx vitest run src/modules/system`: 2 arquivos e 7 testes passaram, entre eles o `application-restart-script.adapter.spec.ts`, que não foi alterado.

## 5. Instância principal durante os testes

- Monitor em segundo plano: a cada 2s, um curl em `127.0.0.1:3000/` e o pid que escuta na porta 3000, das 00:49:39 às 00:56:16. Foram **196 amostras, todas com HTTP 404** (a raiz não tem rota; o que importa é a resposta) **e todas com o pid 629651**. Nenhuma falhou nem deu 000.
- `npx pm2 pid thiago-agent` no daemon padrão: vazio antes e depois, porque a principal roda fora do pm2 (seção 1).
- Os contêineres `thiago-agent-postgres-1` (5432) e `thiago-agent-redis-1` (6379) continuaram no ar.
- `restart-test-instance.sh teardown`: o app e o daemon pm2 de teste foram removidos, e os contêineres, a rede e o volume de teste também. As portas 3100, 5433 e 6380 ficaram livres. A cópia `../thiago-agent-restart-test` e os logs em `~/.pm2-thiago-agent-restart-test` continuam lá e podem ser apagados à mão.

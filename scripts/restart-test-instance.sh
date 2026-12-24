#!/usr/bin/env bash
# Instância de teste do restart (NOUS-032): cópia do código fora do repositório, porta própria, pm2 com daemon próprio
# (PM2_HOME), Postgres e Redis em contêiner próprios e integrações desligadas. Não toca na instância principal.
# Uso: scripts/restart-test-instance.sh setup | start [opções do restart.sh] | restart [opções] | status | teardown
set -uo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEST_DIR="${RESTART_TEST_DIR:-$(dirname "$PROJECT_DIR")/thiago-agent-restart-test}"
TEST_PM2_HOME="${RESTART_TEST_PM2_HOME:-$HOME/.pm2-thiago-agent-restart-test}"
TEST_PORT="${RESTART_TEST_PORT:-3100}"
TEST_INSTANCE=thiago-agent-restart-test
TEST_ECOSYSTEM=ecosystem.restart-test.config.cjs
TEST_COMPOSE_FILE=docker-compose.restart-test.yml
TEST_COMPOSE_PROJECT=thiago-agent-restart-test
MAIN_INSTANCE=thiago-agent
MAIN_DEFAULT_PORT=3000

die() {
  echo "FALHA: $*" >&2
  exit 1
}

print_usage() {
  cat >&2 <<USAGE
Uso: scripts/restart-test-instance.sh <comando>
  setup      copia o código para $TEST_DIR (sem .git, .env, sessão do WhatsApp, storage, dist e node_modules)
             e sobe Postgres (5433) e Redis (6380) de teste
  start      primeira subida da instância de teste pelo restart.sh da cópia (aceita opções do restart.sh)
  restart    mesmo que start: reinicia a instância de teste e confirma que voltou
  status     pid no pm2 de teste, listener e resposta HTTP na porta $TEST_PORT
  teardown   remove o app do pm2 de teste, encerra esse daemon e derruba os contêineres de teste (com volume)
USAGE
}

pm2_test() {
  PM2_HOME="$TEST_PM2_HOME" "$PROJECT_DIR/node_modules/.bin/pm2" "$@"
}

compose_test() {
  docker compose -p "$TEST_COMPOSE_PROJECT" -f "$PROJECT_DIR/$TEST_COMPOSE_FILE" "$@"
}

# Porta da principal pelo daemon pm2 padrão (só leitura). Vazio se ela não roda pelo pm2.
main_instance_port() {
  local main_pid
  main_pid="$(env -u PM2_HOME "$PROJECT_DIR/node_modules/.bin/pm2" pid "$MAIN_INSTANCE" 2>/dev/null | grep -E '^[1-9][0-9]*$' | head -n 1)"
  [ -n "$main_pid" ] || return 0
  ss -ltnpH 2>/dev/null | grep -E "pid=$main_pid," | awk '{print $4}' | grep -oE '[0-9]+$' | head -n 1
}

check_guards() {
  local main_port
  [ -n "$TEST_PM2_HOME" ] || die "PM2_HOME de teste vazio"
  [ "$(realpath -m "$TEST_PM2_HOME")" != "$(realpath -m "$HOME/.pm2")" ] || die "PM2_HOME de teste é o daemon padrão da principal"
  [ "$TEST_INSTANCE" != "$MAIN_INSTANCE" ] || die "o nome da instância de teste é o da principal"
  [[ "$TEST_PORT" =~ ^[1-9][0-9]*$ ]] || die "porta de teste inválida: $TEST_PORT"
  [ "$TEST_PORT" != "$MAIN_DEFAULT_PORT" ] || die "porta de teste $TEST_PORT é a porta padrão da principal"
  main_port="$(main_instance_port)"
  [ -z "$main_port" ] || [ "$TEST_PORT" != "$main_port" ] || die "porta de teste $TEST_PORT é a porta em que a principal escuta"
  case "$(realpath -m "$TEST_DIR")/" in
    "$PROJECT_DIR"/*) die "a cópia de teste não pode ficar dentro do repositório principal ($TEST_DIR)" ;;
  esac
  [[ "$(basename "$TEST_DIR")" == *restart-test* ]] || die "a pasta da cópia precisa ter 'restart-test' no nome ($TEST_DIR)"
}

setup() {
  mkdir -p "$TEST_DIR" || die "não deu para criar $TEST_DIR"
  # --delete não apaga o que está excluído na cópia (storage, dist e o symlink de node_modules ficam).
  rsync -a --delete \
    --exclude='/.git' \
    --include='.env.example' --exclude='.env' --exclude='.env.*' \
    --exclude='.whatsapp-auth*' --exclude='/storage' --exclude='/dist' --exclude='/node_modules' \
    --exclude='/models' --exclude='*.local.json' \
    "$PROJECT_DIR/" "$TEST_DIR/" || die "rsync para $TEST_DIR falhou"
  ln -sfn "$PROJECT_DIR/node_modules" "$TEST_DIR/node_modules" || die "não deu para ligar node_modules"
  mkdir -p "$TEST_DIR/storage/logs" "$TEST_DIR/storage/agent-workspace"
  compose_test up -d --wait || die "docker compose de teste não subiu"
  echo "OK: cópia em $TEST_DIR, Postgres de teste em 127.0.0.1:5433 e Redis de teste em 127.0.0.1:6380"
}

run_restart() {
  [ -x "$TEST_DIR/scripts/restart.sh" ] || die "cópia não encontrada em $TEST_DIR; rode setup antes"
  RESTART_TEST_PORT="$TEST_PORT" PM2_HOME="$TEST_PM2_HOME" "$TEST_DIR/scripts/restart.sh" \
    --instance "$TEST_INSTANCE" --ecosystem "$TEST_ECOSYSTEM" --port "$TEST_PORT" "$@"
}

status() {
  local pids code
  pids="$(pm2_test pid "$TEST_INSTANCE" 2>/dev/null | grep -E '^[1-9][0-9]*$' | tr '\n' ' ')"
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$TEST_PORT/" 2>/dev/null)"
  echo "pid no pm2 de teste: ${pids:-nenhum}"
  echo "listeners na porta $TEST_PORT: $(ss -ltnpH "sport = :$TEST_PORT" 2>/dev/null | grep -oE 'pid=[0-9]+' | sort -u | tr '\n' ' ')"
  echo "HTTP na porta $TEST_PORT: ${code:-000}"
}

teardown() {
  pm2_test delete "$TEST_INSTANCE" >/dev/null 2>&1
  pm2_test kill >/dev/null 2>&1
  compose_test down -v || die "docker compose down de teste falhou"
  echo "OK: app de teste removido, daemon pm2 de teste encerrado e contêineres de teste derrubados (a cópia em $TEST_DIR fica)"
}

command="${1:-}"
[ "$#" -gt 0 ] && shift
case "$command" in
  setup) check_guards; setup ;;
  start | restart) check_guards; run_restart "$@" ;;
  status) check_guards; status ;;
  teardown) check_guards; teardown ;;
  -h | --help) print_usage ;;
  *) print_usage; exit 2 ;;
esac

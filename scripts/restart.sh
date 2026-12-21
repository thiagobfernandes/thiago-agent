#!/usr/bin/env bash
# Compila e, só se o build passar, agenda o restart do app no pm2 fora da árvore de processos de quem chamou.
set -uo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR" || exit 1

APP_NAME=thiago-agent
ECOSYSTEM_FILE="$PROJECT_DIR/ecosystem.config.cjs"
LOG_DIR="$PROJECT_DIR/storage/logs"
BUILD_LOG="$LOG_DIR/build.log"
RESTART_LOG="$LOG_DIR/restart.log"
ERROR_TAIL_LINES=30
RESTART_DELAY_SECONDS=3

mkdir -p "$LOG_DIR"

run_build() {
  if command -v yarn >/dev/null 2>&1; then
    yarn build
  else
    npm run build
  fi
}

resolve_pm2_command() {
  if [ -x "$PROJECT_DIR/node_modules/.bin/pm2" ]; then
    printf '%q' "$PROJECT_DIR/node_modules/.bin/pm2"
  else
    printf 'npx --no-install pm2'
  fi
}

if ! run_build >"$BUILD_LOG" 2>&1; then
  {
    echo "Build falhou; o app NÃO foi reiniciado."
    tail -n "$ERROR_TAIL_LINES" "$BUILD_LOG"
  } >&2
  exit 1
fi

PM2_COMMAND="$(resolve_pm2_command)"

# Chamado de dentro do app, o script herda as variáveis que o pm2 injeta no processo (pm_id, name...): o CLI não pode vê-las.
unset_pm2_process_env() {
  local pm2_variable
  for pm2_variable in $(compgen -e | grep -E '^(pm_|axm_|PM2_JSON_PROCESSING$|NODE_APP_INSTANCE$|unique_id$|name$|status$|restart_time$|created_at$|exit_code$|instance_var$|vizion_running$|km_link$|unstable_restarts$|version$|prev_restart_delay$|node_args$|exec_mode$|exec_interpreter$|namespace$)'); do
    unset "$pm2_variable"
  done
}

unset_pm2_process_env

# setsid + nohup + '&': o restart roda órfão, fora da árvore do app, e o treekill do pm2 não o derruba.
# O sleep dá tempo para quem chamou (o próprio app) terminar de responder antes de ser parado.
echo "[$(date '+%Y-%m-%d %H:%M:%S')] restart de $APP_NAME agendado" >>"$RESTART_LOG"
nohup setsid bash -c "sleep $RESTART_DELAY_SECONDS; $PM2_COMMAND startOrRestart $(printf '%q' "$ECOSYSTEM_FILE")" >>"$RESTART_LOG" 2>&1 </dev/null &

echo "Build ok; restart agendado."
exit 0

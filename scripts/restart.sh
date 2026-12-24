#!/usr/bin/env bash
# Compila, reinicia a instância no pm2 e só dá OK quando ela volta a responder na porta.
# Uso: scripts/restart.sh [--instance <nome>] [--ecosystem <arquivo>] [--port <n>] [--timeout <s>] [--detach] [--skip-build]
# Saída: 0 = OK (ou, no modo desacoplado, build ok e restart agendado); 1 = FALHA; 2 = argumento inválido.
set -uo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR" || exit 1

LOG_DIR="$PROJECT_DIR/storage/logs"
BUILD_LOG="$LOG_DIR/build.log"
RESTART_LOG="$LOG_DIR/restart.log"
APP_ERROR_LOG="$LOG_DIR/app.error.log"
ERROR_TAIL_LINES=30
# Tempo para quem chamou (o próprio app, no modo desacoplado) terminar de responder antes de ser parado.
DETACHED_START_DELAY_SECONDS=3
# Maior que o min_uptime (10s) do ecosystem: um processo em crash loop não passa por esta janela.
STABILITY_WINDOW_SECONDS=12
POLL_INTERVAL_SECONDS=1
HTTP_PROBE_TIMEOUT_SECONDS=3

instance=thiago-agent
ecosystem_file=ecosystem.config.cjs
port=''
timeout_seconds=90
detach=false
skip_build=false
is_detached_child="${RESTART_DETACHED_CHILD:-}"
unset RESTART_DETACHED_CHILD

print_usage() {
  cat >&2 <<'USAGE'
Uso: scripts/restart.sh [opções]
  --instance <nome>      app no pm2 (padrão: thiago-agent)
  --ecosystem <arquivo>  ecosystem do pm2, relativo à raiz (padrão: ecosystem.config.cjs)
  --port <n>             porta HTTP da instância (padrão: PORT do ambiente ou a porta em que o pid atual escuta)
  --timeout <s>          espera máxima para a instância voltar a responder (padrão: 90)
  --detach               compila, responde e faz o restart em segundo plano (resultado em storage/logs/restart.log)
  --skip-build           não compila antes do restart
Saída: 0 = OK, 1 = FALHA, 2 = argumento inválido.
USAGE
}

fail_usage() {
  echo "Argumento inválido: $1" >&2
  print_usage
  exit 2
}

require_value() {
  [ "$#" -ge 2 ] && [ -n "$2" ] || fail_usage "$1 precisa de um valor"
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --instance) require_value "$@"; instance="$2"; shift 2 ;;
    --ecosystem) require_value "$@"; ecosystem_file="$2"; shift 2 ;;
    --port) require_value "$@"; port="$2"; shift 2 ;;
    --timeout) require_value "$@"; timeout_seconds="$2"; shift 2 ;;
    --detach) detach=true; shift ;;
    --skip-build) skip_build=true; shift ;;
    -h | --help) print_usage; exit 0 ;;
    *) fail_usage "$1" ;;
  esac
done

[[ "$instance" =~ ^[A-Za-z0-9._-]+$ ]] || fail_usage "--instance '$instance' (use letras, números, ponto, hífen ou sublinhado)"
[[ "$timeout_seconds" =~ ^[1-9][0-9]*$ ]] || fail_usage "--timeout '$timeout_seconds' (inteiro positivo em segundos)"
case "$ecosystem_file" in /*) ;; *) ecosystem_file="$PROJECT_DIR/$ecosystem_file" ;; esac
[ -f "$ecosystem_file" ] || fail_usage "--ecosystem '$ecosystem_file' não existe"

# Chamado de dentro do app (pm_id presente), quem chamou será parado pelo restart: o resultado não pode depender dele.
if [ -n "${pm_id:-}" ] && [ -z "$is_detached_child" ]; then
  detach=true
fi

mkdir -p "$LOG_DIR"

timestamp() {
  date '+%Y-%m-%d %H:%M:%S'
}

# No filho desacoplado a saída vai para o restart.log, então cada linha leva a data.
say() {
  if [ -n "$is_detached_child" ]; then
    echo "[$(timestamp)] $*"
  else
    echo "$*"
  fi
}

resolve_pm2_command() {
  if [ -x "$PROJECT_DIR/node_modules/.bin/pm2" ]; then
    PM2_COMMAND=("$PROJECT_DIR/node_modules/.bin/pm2")
  else
    PM2_COMMAND=(npx --no-install pm2)
  fi
}

# Chamado de dentro do app, o script herda as variáveis que o pm2 injeta no processo (pm_id, name...): o CLI não pode vê-las.
# PORT também sai: com startOrRestart o pm2 junta o ambiente do CLI ao do app, e a porta da instância vem do ecosystem ou do .env dela.
unset_inherited_process_env() {
  local inherited_variable
  for inherited_variable in $(compgen -e | grep -E '^(pm_|axm_|PM2_JSON_PROCESSING$|NODE_APP_INSTANCE$|unique_id$|name$|status$|restart_time$|created_at$|exit_code$|instance_var$|vizion_running$|km_link$|unstable_restarts$|version$|prev_restart_delay$|node_args$|exec_mode$|exec_interpreter$|namespace$|PORT$)'); do
    unset "$inherited_variable"
  done
}

# Só o pid: `pm2 jlist`/`pm2 env` trariam as variáveis de ambiente do app.
current_pm2_pids() {
  "${PM2_COMMAND[@]}" pid "$instance" 2>/dev/null | grep -E '^[1-9][0-9]*$'
}

listener_pids() {
  ss -ltnpH "sport = :$1" 2>/dev/null | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u
}

port_has_listener() {
  [ -n "$(ss -ltnH "sport = :$1" 2>/dev/null)" ]
}

describe_process() {
  ps -o pid=,args= -p "$1" 2>/dev/null | sed 's/^ *//' | cut -c1-160
}

http_status() {
  curl -s -o /dev/null -w '%{http_code}' --max-time "$HTTP_PROBE_TIMEOUT_SECONDS" "http://127.0.0.1:$1/" 2>/dev/null
}

error_log_size() {
  if [ -f "$APP_ERROR_LOG" ]; then
    stat -c %s "$APP_ERROR_LOG"
  else
    echo 0
  fi
}

report_failure() {
  local reason="$1"
  {
    say "FALHA: $reason"
    if [ -f "$APP_ERROR_LOG" ] && [ "$(error_log_size)" -gt "$error_log_offset" ]; then
      echo "--- final de storage/logs/app.error.log desde o restart ---"
      tail -c "+$((error_log_offset + 1))" "$APP_ERROR_LOG" | tail -n "$ERROR_TAIL_LINES"
    fi
  } >&2
  exit 1
}

resolve_port() {
  local pid listening_port
  [ -n "$port" ] && return 0
  if [ -n "${PORT:-}" ]; then
    port="$PORT"
    return 0
  fi
  pid="$(current_pm2_pids | head -n 1)"
  if [ -n "$pid" ]; then
    listening_port="$(ss -ltnpH 2>/dev/null | grep -E "pid=$pid," | awk '{print $4}' | grep -oE '[0-9]+$' | head -n 1)"
    if [ -n "$listening_port" ]; then
      port="$listening_port"
      return 0
    fi
  fi
  fail_usage "não deu para descobrir a porta de $instance; informe --port"
}

run_build() {
  if command -v yarn >/dev/null 2>&1; then
    yarn build
  else
    npm run build
  fi
}

acquire_lock() {
  local lock_file="$LOG_DIR/restart-$instance.lock"
  exec 9>"$lock_file"
  if ! flock -n 9; then
    echo "FALHA: restart de $instance já em andamento (trava $lock_file); nada foi feito." >&2
    exit 1
  fi
}

check_port_owner() {
  local previous_pid="$1" occupant
  port_has_listener "$port" || return 0
  for occupant in $(listener_pids "$port"); do
    if [ "$occupant" != "$previous_pid" ]; then
      report_failure "porta $port ocupada por outro processo (pid $(describe_process "$occupant")); nada foi reiniciado"
    fi
  done
  if [ -z "$(listener_pids "$port")" ]; then
    report_failure "porta $port ocupada por um processo de outro usuário; nada foi reiniciado"
  fi
}

# Exatamente um pid no pm2, diferente do anterior, escutando na porta e respondendo HTTP (não há /health: qualquer status serve).
wait_until_responding() {
  local previous_pid="$1" deadline pids pid_count new_pid code listeners last_state='sem pid no pm2'
  deadline=$((SECONDS + timeout_seconds))
  while [ "$SECONDS" -lt "$deadline" ]; do
    pids="$(current_pm2_pids)"
    pid_count="$(printf '%s' "$pids" | grep -c .)"
    new_pid="$(printf '%s' "$pids" | head -n 1)"
    if [ "$pid_count" -gt 1 ]; then
      last_state="$pid_count pids no pm2 para $instance ($(echo $pids))"
    elif [ "$pid_count" -eq 0 ]; then
      last_state='sem pid no pm2 (processo parado ou reiniciando)'
    elif [ -n "$previous_pid" ] && [ "$new_pid" = "$previous_pid" ]; then
      last_state="pid $new_pid ainda é o anterior"
    elif [ "$(listener_pids "$port" | tr '\n' ' ')" != "$new_pid " ]; then
      listeners="$(listener_pids "$port" | tr '\n' ' ')"
      if [ -z "$listeners" ]; then
        last_state="pid $new_pid não está escutando na porta $port (subindo ou caindo no boot)"
      else
        last_state="porta $port escutada por pid ${listeners% }, não só pelo pid $new_pid"
      fi
    else
      code="$(http_status "$port")"
      if [ -n "$code" ] && [ "$code" != 000 ]; then
        confirmed_pid="$new_pid"
        confirmed_http_status="$code"
        return 0
      fi
      last_state="pid $new_pid escuta na porta $port, mas não respondeu HTTP"
    fi
    sleep "$POLL_INTERVAL_SECONDS"
  done
  report_failure "$instance não voltou a responder na porta $port em ${timeout_seconds}s (último estado: $last_state)"
}

confirm_stable() {
  local pids
  sleep "$STABILITY_WINDOW_SECONDS"
  pids="$(current_pm2_pids | tr '\n' ' ')"
  if [ "$pids" != "$confirmed_pid " ] || ! kill -0 "$confirmed_pid" 2>/dev/null; then
    report_failure "$instance caiu depois de subir (pid $confirmed_pid não ficou ${STABILITY_WINDOW_SECONDS}s no ar; pids agora: ${pids:-nenhum})"
  fi
  if [ "$(listener_pids "$port" | tr '\n' ' ')" != "$confirmed_pid " ]; then
    report_failure "pid $confirmed_pid deixou de ser o único processo escutando na porta $port"
  fi
}

restart_and_confirm() {
  local previous_pid pm2_output
  previous_pid="$(current_pm2_pids | head -n 1)"
  error_log_offset="$(error_log_size)"
  check_port_owner "$previous_pid"
  if ! pm2_output="$("${PM2_COMMAND[@]}" startOrRestart "$ecosystem_file" --only "$instance" 2>&1)"; then
    report_failure "pm2 startOrRestart falhou: $(printf '%s' "$pm2_output" | tail -n 5)"
  fi
  wait_until_responding "$previous_pid"
  confirm_stable
  say "OK: $instance reiniciada, pid $confirmed_pid${previous_pid:+ (antes $previous_pid)}, respondendo na porta $port (HTTP $confirmed_http_status)"
  exit 0
}

error_log_offset=0
confirmed_pid=''
confirmed_http_status=''
PM2_COMMAND=()

resolve_pm2_command
resolve_port
[[ "$port" =~ ^[1-9][0-9]*$ ]] && [ "$port" -le 65535 ] || fail_usage "porta '$port'"

if [ -n "$is_detached_child" ]; then
  # A trava (fd 9) foi herdada do pai e segue presa até o filho terminar.
  sleep "$DETACHED_START_DELAY_SECONDS"
  restart_and_confirm
fi

acquire_lock

if [ "$skip_build" = false ] && ! run_build >"$BUILD_LOG" 2>&1; then
  {
    echo "Build falhou; o app NÃO foi reiniciado."
    tail -n "$ERROR_TAIL_LINES" "$BUILD_LOG"
  } >&2
  exit 1
fi

unset_inherited_process_env

if [ "$detach" = true ]; then
  # setsid + nohup + '&': o restart roda órfão, fora da árvore do app, e o treekill do pm2 não o derruba.
  echo "[$(timestamp)] restart de $instance agendado (porta $port)" >>"$RESTART_LOG"
  RESTART_DETACHED_CHILD=1 nohup setsid bash "$PROJECT_DIR/scripts/restart.sh" \
    --instance "$instance" --ecosystem "$ecosystem_file" --port "$port" --timeout "$timeout_seconds" --skip-build \
    >>"$RESTART_LOG" 2>&1 </dev/null &
  echo "Build ok; restart agendado."
  exit 0
fi

restart_and_confirm

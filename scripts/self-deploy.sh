#!/usr/bin/env bash
# Uso: scripts/self-deploy.sh <branch nous/código> [--port <n>]
# Sobe no próprio NOUS a entrega de uma tarefa: testa e compila no worktree da branch, abre e mergeia o PR, atualiza a
# pasta principal e reinicia pelo restart.sh. Se o restart falhar, reverte o merge e reinicia a versão anterior.
# O resultado final vai para storage/logs/self-deploy.last (o aviso de "on-line" do James manda para o dono).
set -uo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="$PROJECT_DIR/storage/logs"
LOG_FILE="$LOG_DIR/self-deploy.log"
RESULT_FILE="$LOG_DIR/self-deploy.last"
BRANCH_PATTERN='^nous/[a-z0-9-]+$'
branch="${1:-}"
shift || true
port="${PORT:-3000}"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --port) port="${2:-}"; shift 2 ;;
    *) echo "opção desconhecida: $1" >&2; exit 2 ;;
  esac
done

[[ "$branch" =~ $BRANCH_PATTERN ]] || { echo "branch inválida: use nous/<código>" >&2; exit 2; }
[[ "$port" =~ ^[0-9]+$ ]] || { echo "porta inválida" >&2; exit 2; }
mkdir -p "$LOG_DIR"

# Chamado de dentro do app, o restart vai derrubar quem chamou: o deploy roda órfão (setsid + nohup), fora da árvore do pm2.
if [ -z "${SELF_DEPLOY_CHILD:-}" ]; then
  env -u pm_id -u name -u PM2_HOME -u PM2_USAGE SELF_DEPLOY_CHILD=1 nohup setsid bash "$0" "$branch" --port "$port" >>"$LOG_FILE" 2>&1 </dev/null &
  echo "Deploy de $branch agendado."
  exit 0
fi

say() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }
finish() {
  say "$1"
  echo "$1" >"$RESULT_FILE"
  exit "${2:-0}"
}

cd "$PROJECT_DIR" || finish "FALHA: pasta do NOUS não encontrada" 1
say "deploy de $branch iniciado"
[ "$(git rev-parse --abbrev-ref HEAD)" = "main" ] || finish "FALHA: a pasta principal não está na main; nada foi alterado" 1
git diff --quiet HEAD -- || finish "FALHA: a pasta principal tem alterações sem commit; nada foi alterado" 1
worktree="$(git worktree list --porcelain | awk -v ref="refs/heads/$branch" '/^worktree /{path=$2} $0=="branch "ref{print path}')"
[ -n "$worktree" ] || finish "FALHA: não achei o worktree da branch $branch" 1

say "testando e compilando no worktree"
if ! (cd "$worktree" && npm run build >/dev/null 2>&1 && AGENT_WORKSPACE_PATH=/tmp npx vitest run >/dev/null 2>&1); then
  finish "FALHA: build ou testes da $branch falharam no worktree; nada foi alterado" 1
fi

previous="$(git rev-parse --short HEAD)"
title="$(git log -1 --format=%s "$branch")"
git push -q -u origin "$branch" || finish "FALHA: push da $branch falhou; nada foi alterado" 1
gh pr view "$branch" >/dev/null 2>&1 ||
  gh pr create --base main --head "$branch" --title "$title" --body "Entrega do NOUS na branch $branch, testada e compilada no worktree antes do merge." >/dev/null ||
  finish "FALHA: não consegui abrir o PR da $branch" 1
gh pr merge "$branch" --merge >/dev/null || finish "FALHA: não consegui mergear o PR da $branch" 1
git pull -q --ff-only origin main || finish "FALHA: merge feito no GitHub, mas o pull na pasta principal falhou; o app segue na versão $previous" 1
merged="$(git rev-parse --short HEAD)"

say "reiniciando na versão $merged"
if bash "$PROJECT_DIR/scripts/restart.sh" --port "$port"; then
  finish "OK: $branch no ar (versão $merged, antes $previous)."
fi

say "restart falhou; revertendo o merge"
git revert -m 1 --no-edit HEAD >/dev/null 2>&1 && git push -q origin main || git reset -q --hard "$previous"
bash "$PROJECT_DIR/scripts/restart.sh" --port "$port" ||
  finish "FALHA GRAVE: o restart da $branch falhou e o da versão anterior também; veja storage/logs/restart.log" 1
finish "FALHA: o restart da $branch falhou; reverti o merge e voltei para a versão anterior ($previous)." 1

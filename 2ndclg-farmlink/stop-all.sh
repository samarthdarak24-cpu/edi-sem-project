#!/usr/bin/env bash
# Stop every FarmLink service started by start-all.sh.
#
# The ports are read from .env rather than hardcoded. They used to be hardcoded
# to 3001 / 5173 / 8000, which silently missed this project's real ports: the
# API runs on 3011 and Saathi on 8001 (see the notes in .env), so "stop
# everything" left two services running and the next start-all.sh died with
# EADDRINUSE while still reporting success.
#
# Override any port the same way start-all.sh does:
#   API_PORT=3011 SAATHI_PORT=8001 ./stop-all.sh
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

# --- resolve ports (explicit env > .env > default) --------------------------
env_port() { # env_port <VARIABLE_NAME> -> port number, or empty
  [ -f .env ] || return 0
  local url
  url=$(grep -E "^$1=" .env | tail -1 | cut -d= -f2- | tr -d '"'"'"' \r')
  [ -n "$url" ] || return 0
  printf '%s' "$url" | grep -oE '[0-9]+$'
}

WEB_PORT="${WEB_PORT:-5173}"
API_PORT="${API_PORT:-$(env_port API_PROXY_TARGET)}"
API_PORT="${API_PORT:-3011}"
SAATHI_PORT="${SAATHI_PORT:-$(env_port VITE_SAITHI_URL)}"
SAATHI_PORT="${SAATHI_PORT:-8001}"

kill_port() {
  local port="$1" label="$2" pids
  pids=$(netstat -ano 2>/dev/null | grep LISTENING | grep -E "[:.]$port " | awk '{print $NF}' | sort -u)
  if [ -z "$pids" ]; then
    echo "  :$port ($label) — nothing running"
    return
  fi
  for pid in $pids; do
    if MSYS_NO_PATHCONV=1 taskkill /F /PID "$pid" > /dev/null 2>&1; then
      echo "  :$port ($label) — stopped pid $pid"
    else
      echo "  :$port ($label) — could not stop pid $pid"
    fi
  done
}

echo "==> Stopping FarmLink services"
kill_port "$API_PORT" "API"
kill_port "$WEB_PORT" "web"
kill_port "$SAATHI_PORT" "Saathi"
# Vite silently falls back to the next free port when 5173 is taken, which
# leaves an orphan the next start cannot reuse.
kill_port "$((WEB_PORT + 1))" "web (fallback)"

sleep 1
echo
echo "==> Ports still listening"
netstat -ano 2>/dev/null | grep LISTENING | grep -E ":($API_PORT|$WEB_PORT|$SAATHI_PORT) " \
  || echo "  (all clear)"

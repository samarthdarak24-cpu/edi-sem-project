#!/usr/bin/env bash
# FarmLink — start every service.
#
#   API server ........ http://localhost:$API_PORT    (default 3011)
#   Web app (Vite) .... http://localhost:$WEB_PORT    (default 5173)
#   Saathi voice AI ... http://localhost:$SAATHI_PORT (default 8001)
#
# Ports are read from .env so this script and the app agree. They used to be
# hardcoded to 3001/5173/8000, which on this machine is wrong: 3001 and 8000
# belong to an unrelated local project, and the app is configured for 3011/8001.
# Starting on the wrong ports meant every service died with EADDRINUSE while the
# script still printed "LISTENING" — it was reporting the *other* project's
# processes and looked like a success.
#
# That is why this script now HEALTH-CHECKS what it started instead of trusting
# netstat, and greps the logs for EADDRINUSE.
#
# Override if needed:
#   API_PORT=3011 WEB_PORT=5173 SAATHI_PORT=8001 ./start-all.sh
#
# Logs: server-dev.log, frontend-run.log, saathi/backend/saathi-run.log
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

env_port() {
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

# Refuse to start on top of a live stack — that is the failure mode above.
if netstat -ano 2>/dev/null | grep LISTENING | grep -qE ":($API_PORT|$WEB_PORT) "; then
  echo "!! Something is already listening on :$API_PORT or :$WEB_PORT."
  echo "   Run ./stop-all.sh first (or pick other ports)."
  exit 1
fi

: > server-dev.log
: > frontend-run.log
: > saathi/backend/saathi-run.log

echo "==> API server on :$API_PORT"
( cd server && nohup npx tsx src/index.ts > ../server-dev.log 2>&1 & )

echo "==> Web app on :$WEB_PORT (proxy -> :$API_PORT)"
API_PROXY_TARGET="http://localhost:$API_PORT" \
  nohup npx vite --port "$WEB_PORT" --host > frontend-run.log 2>&1 &

echo "==> Saathi voice AI on :$SAATHI_PORT"
( cd saathi && \
  PORT="$SAATHI_PORT" \
  FARMILINK_API_URL="http://localhost:$API_PORT/api" \
  WS_ALLOWED_ORIGINS="http://localhost:$WEB_PORT" \
  nohup ./backend/.venv/Scripts/python.exe -m uvicorn backend.main:app \
    --host 127.0.0.1 --port "$SAATHI_PORT" > backend/saathi-run.log 2>&1 & )

# --- wait for readiness -----------------------------------------------------
printf '==> Waiting for services'
for _ in $(seq 1 30); do
  printf '.'
  sleep 2
  if curl -fsS -o /dev/null "http://localhost:$API_PORT/api/health" 2>/dev/null; then break; fi
done
echo

echo
echo "==> Health checks"
fail=0
check() { # check <label> <url>
  if curl -fsS -o /dev/null --max-time 10 "$2" 2>/dev/null; then
    echo "  OK    $1  $2"
  else
    echo "  FAIL  $1  $2"; fail=1
  fi
}
check "API  " "http://localhost:$API_PORT/api/health"
check "Web  " "http://localhost:$WEB_PORT/"
check "Proxy" "http://localhost:$WEB_PORT/api/health"
check "Saathi" "http://localhost:$SAATHI_PORT/health"

if grep -l EADDRINUSE server-dev.log frontend-run.log saathi/backend/saathi-run.log >/dev/null 2>&1; then
  echo
  echo "!! EADDRINUSE found in a log — a port was already taken:"
  grep -l EADDRINUSE server-dev.log frontend-run.log saathi/backend/saathi-run.log | sed 's/^/     /'
  fail=1
fi

echo
if [ "$fail" -eq 0 ]; then
  echo "==> All services up."
  echo "    Web app (dev) : http://localhost:$WEB_PORT"
  echo "    API           : http://localhost:$API_PORT/api/health"
  echo "    Saathi        : http://localhost:$SAATHI_PORT/health"
else
  echo "==> Some services FAILED — check the logs above."
  exit 1
fi

#!/usr/bin/env bash
# Run FarmLink / KisanNexus on custom ports (defaults: web 5183, api 3011).
#
#   ./start-port.sh              -> web :5183, api :3011
#   ./start-port.sh 5200 3020    -> web :5200, api :3020
#
# The API port is passed through PORT; the web app is told where the API lives
# via VITE_API_BASE / VITE_API_ORIGIN. This does NOT touch an instance already
# running on the default ports (5173/5174 + 3001).
#
# Logs: server-dev-<api>.log, frontend-run-<web>.log

set -e
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

WEB_PORT="${1:-5183}"
API_PORT="${2:-3011}"

port_busy() {
  netstat -ano | grep LISTENING | grep -qE "[:.]$1 " && return 0 || return 1
}

for p in "$WEB_PORT" "$API_PORT"; do
  if port_busy "$p"; then
    echo "!! port $p is already in use — pick another (./start-port.sh <web> <api>)" >&2
    exit 1
  fi
done

echo "==> Starting API server on :$API_PORT"
( cd server && PORT="$API_PORT" nohup npx tsx src/index.ts > "../server-dev-$API_PORT.log" 2>&1 & )

echo "==> Starting web app on :$WEB_PORT (API -> :$API_PORT)"
# API_PROXY_TARGET is what vite.config.ts reads to route /api to the backend.
# VITE_API_BASE is deliberately NOT set: an absolute base makes the browser
# bypass the proxy and call that origin directly.
API_PROXY_TARGET="http://localhost:$API_PORT" \
VITE_API_ORIGIN="http://localhost:$API_PORT" \
  nohup npx vite --port "$WEB_PORT" --host > "frontend-run-$WEB_PORT.log" 2>&1 &

sleep 12
echo
echo "==> Listening ports"
netstat -ano | grep LISTENING | grep -E ":($WEB_PORT|$API_PORT) " || echo "(nothing listening yet — check the logs)"
echo
echo "    Web  -> http://localhost:$WEB_PORT"
echo "    API  -> http://localhost:$API_PORT/api/health"

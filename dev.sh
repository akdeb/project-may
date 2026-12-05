#!/usr/bin/env bash
# Run Sprout's server and family page on this laptop (the deployed server is on Railway; see AGENTS.md).
#   ./dev.sh       server on :8020, family page on :3000. Ctrl-C stops both.
# Needs: uv, Node 20+, server/.env and web/.env.local (copy the .env.example files).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .logs
(cd server && uv sync -q && exec uv run uvicorn main:app --host 0.0.0.0 --port 8020 \
  --ws-ping-interval 20 --ws-ping-timeout 120) >.logs/server.log 2>&1 &
PIDS=($!)
(cd web && { [ -d node_modules ] || npm install --silent; } && exec npm run dev) >.logs/web.log 2>&1 &
PIDS+=($!)
trap 'kill "${PIDS[@]}" 2>/dev/null; exit 0' INT TERM
LAN=$(ipconfig getifaddr en0 2>/dev/null || hostname -I | awk '{print $1}')
echo "server: ws://$LAN:8020 (health: http://localhost:8020/health)   family page: http://localhost:3000"
echo "to point the board here: secrets.h VOICE_HOST \"$LAN\", VOICE_PORT 8020, VOICE_TLS 0"
tail -n 0 -F .logs/server.log | grep --line-buffered -vE "httpx|GET /health"

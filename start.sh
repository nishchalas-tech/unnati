#!/usr/bin/env bash
# UNNATI — one command to run the whole app locally.
#   ./start.sh          build the frontend if needed, then serve on http://localhost:8000
#   ./start.sh --dev    backend with auto-reload on :8000 and Vite on :5173
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-8000}"
MODE="${1:-}"

if [ ! -d backend/.venv ]; then
  echo "→ creating Python virtualenv"
  python3 -m venv backend/.venv
fi
source backend/.venv/bin/activate
python -m pip install --quiet --upgrade pip
python -m pip install --quiet -r backend/requirements.txt

if [ "$MODE" = "--dev" ]; then
  if [ ! -d frontend/node_modules ]; then (cd frontend && npm install); fi
  echo "→ API on http://localhost:${PORT} (reload)"
  (cd backend && uvicorn app.main:app --reload --reload-dir app --port "$PORT") &
  trap 'kill %1 2>/dev/null || true' EXIT
  echo "→ web on http://localhost:5173"
  (cd frontend && npm run dev)
  exit 0
fi

if [ ! -f frontend/dist/index.html ]; then
  echo "→ installing frontend dependencies and building the app"
  (cd frontend && npm install && npm run build)
fi

echo "→ UNNATI is starting on http://localhost:${PORT}"
echo "   leader 9000000001 / 1234 · member 9000000008 / 1111"
cd backend && exec uvicorn app.main:app --host 0.0.0.0 --port "$PORT"

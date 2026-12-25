#!/usr/bin/env bash
# Development launcher: PostgreSQL, FastAPI backend, AI worker and Next.js frontend
#   ./run-dev.sh          on the app's own database
#   ./run-dev.sh --demo   on the separate demo database (see scripts/demo_data.py)

set -e

case "${1:-}" in
  ""|--demo) ;;
  *) echo "Usage: ./run-dev.sh [--demo]" >&2; exit 2 ;;
esac

echo "================================================================="
echo "Kinga Binti — Community Narrative Monitor (Narok & Kajiado Counties)"
echo "================================================================="

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Auto-activate venv inside script if present
if [ -f "${ROOT_DIR}/backend/venv/bin/activate" ]; then
  source "${ROOT_DIR}/backend/venv/bin/activate"
elif [ -f "${ROOT_DIR}/venv/bin/activate" ]; then
  source "${ROOT_DIR}/venv/bin/activate"
fi

if [ -x "${ROOT_DIR}/backend/venv/bin/python" ]; then 
  PYTHON_BIN="${ROOT_DIR}/backend/venv/bin/python"
elif [ -x "${ROOT_DIR}/venv/bin/python" ]; then
  PYTHON_BIN="${ROOT_DIR}/venv/bin/python"
else 
  PYTHON_BIN="python3"
fi

export PYTHONPATH="${ROOT_DIR}:${ROOT_DIR}/backend"
cd "${ROOT_DIR}"

# Passwords must be real before PostgreSQL starts, because it keeps the first one it is given.
for name in POSTGRES_PASSWORD POSTGRES_APP_PASSWORD JWT_SECRET_KEY CONSENT_SIGNING_KEY; do
  if ! grep -qE "^${name}=.+" .env 2>/dev/null || grep -qE "^${name}=['\"]?change-me" .env; then
    echo "ERROR: set a generated ${name} in .env first (see .env.example)." >&2
    exit 1
  fi
done

# The port may belong to something important, so never stop what is using it.
if ! "${PYTHON_BIN}" - "${HOST:-127.0.0.1}" "${PORT:-8000}" <<'PY'
import socket, sys
with socket.socket() as s:
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        s.bind((sys.argv[1], int(sys.argv[2])))
    except OSError as exc:
        sys.exit(f"ERROR: cannot use {sys.argv[1]}:{sys.argv[2]}: {exc.strerror}.")
PY
then
  echo "Nothing was started or stopped. Port ${PORT:-8000} is used by:" >&2
  { ss -ltnp "sport = :${PORT:-8000}" 2>/dev/null || true; } | tail -n +2 >&2
  echo "Stop that program (kill PID; an earlier ./run-dev.sh may still be running), then try again." >&2
  exit 1
fi

# 1. PostgreSQL in Docker, then its tables and the app's role
echo "[1/3] Starting PostgreSQL..."
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --wait db-postgres
# After Docker Compose, which would otherwise recreate the container for the other name.
if [ "${1:-}" = "--demo" ]; then
  export POSTGRES_DB=kingabinti_demo
  echo "DEMO: using the database ${POSTGRES_DB}. Fill it with: python3 scripts/demo_data.py seed"
fi
(cd backend && "${PYTHON_BIN}" -m app.setup_database)

export APP_ENV="${APP_ENV:-development}"  # shows /docs and allows cookies over plain HTTP

# 2. Start FastAPI backend in background
echo "[2/3] Launching FastAPI Backend on http://${HOST:-127.0.0.1}:${PORT:-8000}... (override with HOST/PORT)"
"${PYTHON_BIN}" -m uvicorn backend.app.main:app --host "${HOST:-127.0.0.1}" --port "${PORT:-8000}" --reload --reload-dir backend/app &
BACKEND_PID=$!

# The worker runs translations and transcriptions. It loads a model only when the first job needs it,
# and does not reload itself: restart this script after changing its code.
(cd backend && exec "${PYTHON_BIN}" -m app.worker) &
WORKER_PID=$!

trap "echo 'Stopping servers...'; kill $BACKEND_PID $WORKER_PID 2>/dev/null || true; exit 0" SIGINT SIGTERM EXIT

# Models load on first use, not at startup, so this is quick.
echo "Waiting for the backend..."
for i in $(seq 1 60); do
  if curl -sf "http://${HOST:-127.0.0.1}:${PORT:-8000}/api/health/ready" >/dev/null 2>&1; then
    echo "Backend is up."
    break
  fi
  if [ "$i" -eq 60 ]; then
    echo "ERROR: the backend is not ready after 60s. Check the messages above." >&2
    exit 1
  fi
  sleep 1
done

# 3. Start Next.js frontend (skip upgrade prompt)
echo "[3/3] Launching Next.js Frontend on http://localhost:3000..."
cd "${ROOT_DIR}/frontend"
# Run dev without interactive upgrade prompt
npm run dev -- --no-interactive 2>/dev/null || npm run dev

wait $BACKEND_PID

#!/usr/bin/env bash
# TRIAL of online sources. Uses its own database and ports, never the app's own data.
#   ./run-online-trial.sh           made-up examples only, nothing is asked on the internet
#   ./run-online-trial.sh --live    real public sources can be searched too
#   ./run-online-trial.sh --delete  deletes the trial's database
set -euo pipefail

TRIAL="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The real app's folder, whose PostgreSQL, passwords and Python packages are used.
MAIN="$(dirname "$(git -C "$TRIAL" rev-parse --path-format=absolute --git-common-dir)")"
PY="$MAIN/backend/venv/bin/python"
export POSTGRES_DB=kingabinti_online_trial
export ONLINE_LIVE=false APP_ENV=development PYTHONPATH="$TRIAL/backend"
export CORS_ORIGINS=http://localhost:3100 NEXT_PUBLIC_API_URL=http://localhost:8100

case "${1:-}" in
  "") ;;
  --live) export ONLINE_LIVE=true ;;
  --delete)
    read -r -p "Delete the trial's database and everything in it? Type yes: " answer
    [ "$answer" = yes ] || { echo "Nothing was deleted."; exit 1; }
    (cd "$TRIAL/backend" && "$PY" - <<'PY'
from app.setup_database import connect_as_owner
with connect_as_owner("postgres") as conn:
    conn.execute("DROP DATABASE IF EXISTS kingabinti_online_trial")
print("Deleted. The app's own database was not touched.")
PY
    )
    exit ;;
  *) echo "Usage: ./run-online-trial.sh [--live | --delete]" >&2; exit 2 ;;
esac

# Only for this trial, and never committed: git ignores .env.*
if [ -f "$TRIAL/.env.online" ]; then
  YOUTUBE_API_KEY="$(sed -n 's/^YOUTUBE_API_KEY=//p' "$TRIAL/.env.online" | tail -1)"
  export YOUTUBE_API_KEY
fi
[ -e "$TRIAL/.env" ] || ln -s "$MAIN/.env" "$TRIAL/.env"
for port in 8100 3100; do
  if ss -ltn "sport = :$port" | grep -q LISTEN; then
    echo "Port $port is used, probably by an earlier trial. Stop that first (Ctrl+C)." >&2
    exit 1
  fi
done

echo "[1/3] Database $POSTGRES_DB (the app's own one is not used)"
# From the app's own folder, so that Docker uses the container that already exists.
(cd "$MAIN" && env -u POSTGRES_DB docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --wait db-postgres)
cd "$TRIAL/backend"
"$PY" -m app.setup_database
if ! "$PY" - <<'PY'
import sys
from app.setup_database import connect_as_owner
from app.config import settings
with connect_as_owner(settings.POSTGRES_DB) as conn:
    sys.exit(0 if conn.execute("SELECT 1 FROM users LIMIT 1").fetchone() else 1)
PY
then
  echo "Choose a login for the trial. It works only here."
  "$PY" -m scripts.create_admin
fi

echo "[2/3] Server on port 8100. Real sources: $ONLINE_LIVE"
"$PY" -m uvicorn app.main:app --host 127.0.0.1 --port 8100 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 60); do
  curl -sf http://127.0.0.1:8100/api/health/ready >/dev/null && break
  kill -0 $SERVER 2>/dev/null || { echo "The server stopped. See the messages above." >&2; exit 1; }
  sleep 1
done

echo "[3/3] Open http://localhost:3100/online"
cd "$TRIAL/frontend"
# Only this computer can open it.
npx next dev --hostname localhost --port 3100

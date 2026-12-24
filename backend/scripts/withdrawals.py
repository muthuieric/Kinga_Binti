"""
Keeps withdrawn narratives withdrawn after an older PostgreSQL backup is restored.

    python -m scripts.withdrawals export withdrawals.json   # before restoring, from the live database
    python -m scripts.withdrawals apply withdrawals.json    # right after restoring

The file holds random IDs and times only. Keep a copy next to every database backup.
"""

import argparse
import json
from pathlib import Path

import psycopg

from app.config import settings


def export(conn: psycopg.Connection, path: Path) -> int:
    rows = conn.execute(
        "SELECT narrative_id::text, occurred_at::text, source FROM consent_events"
        " WHERE event = 'withdrawn' ORDER BY id"
    ).fetchall()
    path.write_text(json.dumps(rows, indent=2))
    return len(rows)


def apply(conn: psycopg.Connection, path: Path) -> int:
    """Deletes the listed narratives in one transaction. Returns how many were still stored."""
    deleted = 0
    for narrative_id, occurred_at, source in json.loads(path.read_text()):
        deleted += conn.execute("DELETE FROM narratives WHERE id = %s", (narrative_id,)).rowcount
        conn.execute(
            "INSERT INTO consent_events (narrative_id, event, occurred_at, source)"
            " VALUES (%s, 'withdrawn', %s, %s) ON CONFLICT DO NOTHING",
            (narrative_id, occurred_at, source),
        )
    return deleted


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("action", choices=["export", "apply"])
    parser.add_argument("file", type=Path)
    parser.add_argument("--database", default=settings.POSTGRES_DB)
    args = parser.parse_args()
    with psycopg.connect(
        host=settings.POSTGRES_HOST,
        port=settings.POSTGRES_PORT,
        dbname=args.database,
        user=settings.POSTGRES_APP_USER,
        password=settings.POSTGRES_APP_PASSWORD,
    ) as conn:
        if args.action == "export":
            print(f"{export(conn, args.file)} withdrawals exported.")
        else:
            print(f"{apply(conn, args.file)} restored narratives removed again.")


if __name__ == "__main__":
    main()

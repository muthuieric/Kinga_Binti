"""
Keeps withdrawn narratives withdrawn after an older PostgreSQL backup is restored.

    python -m scripts.withdrawals export withdrawals.json   # before restoring, from the live database
    python -m scripts.withdrawals apply withdrawals.json    # right after restoring

The file holds random IDs and times only. The nightly backups (scripts/backup.py in the repository root)
include this list and print it for "apply": see "Restoring a backup" in docs/TECHNICAL.md.
"""

import argparse
import json
from pathlib import Path

import psycopg

from app import consent_log
from app.config import settings


def export(conn: psycopg.Connection, path: Path) -> int:
    rows = conn.execute(
        # Through JSON, because databases before migration 0005 have no org_id here.
        "SELECT narrative_id::text, occurred_at::text, source, to_jsonb(e) ->> 'org_id'"
        " FROM consent_events e WHERE event = 'withdrawn' ORDER BY id"
    ).fetchall()
    path.write_text(json.dumps(rows, indent=2))
    return len(rows)


def apply(conn: psycopg.Connection, path: Path) -> int:
    """Deletes the listed narratives in one transaction. Returns how many were still stored."""
    deleted = 0
    for narrative_id, occurred_at, source, *org in json.loads(path.read_text()):  # older files: no org
        deleted += conn.execute("DELETE FROM narratives WHERE id = %s", (narrative_id,)).rowcount
        if conn.execute(
            "SELECT 1 FROM consent_events WHERE narrative_id = %s AND event = 'withdrawn'",
            (narrative_id,),
        ).fetchone():
            continue
        # The restored database may be older than the organization.
        known = conn.execute(
            "SELECT id::text FROM organizations WHERE id = %s", (org[0] if org else None,)
        ).fetchone()
        consent_log.add_event(
            conn, narrative_id, consent_log.WITHDRAWN, source=source, occurred_at=occurred_at,
            org_id=known[0] if known else None,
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

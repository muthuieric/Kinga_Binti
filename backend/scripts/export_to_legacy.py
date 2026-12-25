"""
Rollback: rebuilds the old SQLite + JSON files from a backup plus everything since.

    python -m scripts.export_to_legacy --sqlite BACKUP.db --json BACKUP.json \\
        --database narratives_meta --output-dir NEW_FOLDER

Starts from the backup, removes every narrative whose consent was withdrawn, and adds the ones
recorded since the import. Changes neither the backup nor PostgreSQL. Stop the backend first.
"""

import argparse
import json
from pathlib import Path
from typing import Any, Dict

import psycopg

from app.config import settings
from app.database import NOT_SURE_MARK
from app.schemas import NOT_SURE

from .legacy import LegacyData, read_legacy, write_legacy


def rebuild(conn: psycopg.Connection, old: LegacyData) -> tuple[LegacyData, Dict[str, Any]]:
    withdrawn = {
        r["nid"]
        for r in conn.execute(
            "SELECT narrative_id::text AS nid FROM consent_events WHERE event = 'withdrawn'"
        )
    }
    metadata = {k: v for k, v in old.metadata.items() if k not in withdrawn}
    docs = {k: v for k, v in old.docs.items() if k not in withdrawn}
    new = conn.execute(
        """
        SELECT n.id::text AS nid, n.*, c.*, e.occurred_at
        FROM narratives n
        JOIN narrative_contents c ON c.narrative_id = n.id
        JOIN consent_events e ON e.narrative_id = n.id AND e.event = 'granted'
        WHERE NOT n.is_legacy
        """
    ).fetchall()
    for r in new:
        collected = r["collected_at"].isoformat()
        metadata[r["nid"]] = {
            "narrative_id": r["nid"],
            **{k: r[k] for k in ("age_band", "gender", "sub_county", "source_org")},
            "consent_given": 1,
            "consent_timestamp": r["occurred_at"].isoformat(),
            "date_collected": collected,
        }
        not_sure = r["analysis"].pop(NOT_SURE_MARK, False)
        docs[r["nid"]] = {
            "narrative": r["body"],
            **{k: r[k] for k in ("language", "prediction_label", "prediction_score")},
            "label": NOT_SURE if not_sure else r["label"],
            "discourse_stance": r["stance"],
            **r["analysis"],
            "narrative_id": r["nid"],
            "created_at": collected,
        }
    summary = {
        "from_backup": len(old.metadata),
        "withdrawn_removed": len((old.metadata.keys() | old.docs.keys()) & withdrawn),
        "new_added": len(new),
        "metadata": len(metadata),
        "texts": len(docs),
    }
    return LegacyData(metadata, docs), summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--sqlite", type=Path, required=True)
    parser.add_argument("--json", type=Path, required=True)
    parser.add_argument("--database", required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()
    with psycopg.connect(
        host=settings.POSTGRES_HOST,
        port=settings.POSTGRES_PORT,
        dbname=args.database,
        user=settings.POSTGRES_APP_USER,
        password=settings.POSTGRES_APP_PASSWORD,
        options="-c timezone=UTC -c default_transaction_read_only=on",
        row_factory=psycopg.rows.dict_row,
    ) as conn:
        data, summary = rebuild(conn, read_legacy(args.sqlite, args.json))
    write_legacy(args.output_dir, args.sqlite, data)
    print(json.dumps({"output": str(args.output_dir), **summary}, indent=2))


if __name__ == "__main__":
    main()

"""Reading and writing the SQLite + JSON files used before PostgreSQL."""

import hashlib
import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any, Dict, List, NamedTuple

METADATA_COLUMNS = (
    "narrative_id", "age_band", "gender", "sub_county", "source_org",
    "consent_given", "consent_timestamp", "date_collected",
)


class LegacyData(NamedTuple):
    metadata: Dict[str, Dict[str, Any]]
    docs: Dict[str, Dict[str, Any]]

    def digest(self) -> str:
        """Fingerprint of the content, independent of how the files are laid out."""
        content = json.dumps([self.metadata, self.docs], sort_keys=True, ensure_ascii=False)
        return hashlib.sha256(content.encode()).hexdigest()


def read_only(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(f"{Path(path).resolve().as_uri()}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def _by_id(rows: List[Dict[str, Any]], what: str) -> Dict[str, Dict[str, Any]]:
    result = {r["narrative_id"]: r for r in rows}
    if len(result) != len(rows):
        raise SystemExit(f"The {what} contains duplicate narrative IDs.")
    return result


def read_legacy(sqlite_path: Path, json_path: Path) -> LegacyData:
    with closing(read_only(sqlite_path)) as conn:
        rows = [dict(r) for r in conn.execute("SELECT * FROM narrative_metadata")]
    docs = json.loads(Path(json_path).read_text(encoding="utf-8"))
    return LegacyData(_by_id(rows, "SQLite file"), _by_id(docs, "JSON file"))


def write_legacy(folder: Path, source_sqlite: Path, data: LegacyData) -> None:
    """Writes both files to an empty folder; the source file is only read, for its schema."""
    sqlite_path, json_path = folder / "narratives_meta.db", folder / "narratives_docs.json"
    if sqlite_path.exists() or json_path.exists():
        raise SystemExit(f"{folder} already contains narrative files; choose another folder.")
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)

    with closing(read_only(source_sqlite)) as source:
        schema = source.execute(
            "SELECT sql FROM sqlite_master WHERE name = 'narrative_metadata'"
        ).fetchone()[0]
    os.close(os.open(sqlite_path, os.O_CREAT | os.O_EXCL, 0o600))
    columns = ", ".join(METADATA_COLUMNS)
    with closing(sqlite3.connect(sqlite_path)) as conn, conn:
        conn.execute(schema)
        conn.executemany(
            f"INSERT INTO narrative_metadata ({columns}) VALUES ({', '.join('?' * len(METADATA_COLUMNS))})",
            [
                [m[c] for c in METADATA_COLUMNS]
                for m in sorted(data.metadata.values(), key=lambda m: m["date_collected"])
            ],
        )
    with os.fdopen(os.open(json_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w", encoding="utf-8") as f:
        json.dump(list(data.docs.values()), f, indent=2, ensure_ascii=False)

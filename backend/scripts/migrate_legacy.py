"""
Copies the old SQLite + JSON narratives into PostgreSQL, in one transaction.

    python -m scripts.migrate_legacy --sqlite COPY.db --json COPY.json --database narratives_dryrun

This is a dry run: everything is inserted, checked and rolled back. To keep the result, add
    --apply --approved-report REPORT.json
where REPORT.json comes from a dry run that was reviewed. The import stops if the data, counts or
exclusions differ from that report. Use copies from a backup; the source files are only read.
Reports contain IDs and counts, never narrative text.
"""

import argparse
import json
import os
import re
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Tuple

import psycopg

from app import database
from app.config import settings
from app.nlp.corpus_generator import MAA_NARRATIVE_TEMPLATES, SUB_COUNTIES, SWAHILI_NARRATIVE_TEMPLATES

from .legacy import LegacyData, read_legacy

LEGACY_STANCE = "Perpetuating / Cultural Affirmation"
TEST_ORGS = {"Test", "Test Org"}
# Narratives in tests/test_api.py. Its earlier versions saved them to the real files on every run.
TEST_TEXTS = {
    "Katika kijiji chetu, ngariba alikuja kufanya mila ya tohara ya wasichana kabla ya sherehe ya ukeketaji.",
    "Entito ena kake eing'uaa sukulu amu eitasheyie enkaputi o inkishu pee aaku esiankiki.",
    "Tunapinga ukeketaji na tunalinda haki za watoto na haki ya mtoto wa kike kupata elimu badala ya tohara.",
    "Kuozwa kwa mtoto mdogo na ndoa za mapema zinaharibu maisha yake.",
    "Wasichana walilazimishwa kufanyiwa ukeketaji na ngariba katika kijiji.",
    "Entito eitasheyie enkaputi o inkishu pee aaku esiankiki to olosho.",
}
_PLACES = "|".join(map(re.escape, SUB_COUNTIES))
_SAMPLE = re.compile(
    "|".join(
        f"(?:{_PLACES})".join(map(re.escape, t["text"].split("{location}")))
        for t in MAA_NARRATIVE_TEMPLATES + SWAHILI_NARRATIVE_TEMPLATES
    )
)
AGE_BAND_DASHES = {"18-25": "18–25", "26-35": "26–35", "36-50": "36–50"}


def classify(meta: Dict[str, Any], text: str) -> str:
    if _SAMPLE.fullmatch(text):
        return database.GENERATED_SAMPLE
    if text in TEST_TEXTS or meta["source_org"] in TEST_ORGS:
        return database.AUTOMATED_TEST
    return database.UNVERIFIED


def split(data: LegacyData) -> Tuple[List[str], Dict[str, str]]:
    """IDs to import, and the excluded ones with the reason."""
    excluded = {}
    for nid in data.metadata.keys() - data.docs.keys():
        excluded[nid] = "quarantine: metadata without text"
    for nid in data.docs.keys() - data.metadata.keys():
        if data.docs[nid]["narrative"] not in TEST_TEXTS:
            raise SystemExit(f"{nid} has text but no metadata and is not a known test. Stopping.")
        excluded[nid] = "delete: test text without metadata"
    for nid in data.metadata.keys() & data.docs.keys():
        if not data.docs[nid]["narrative"].strip():
            excluded[nid] = "delete: blank text"
    return sorted(data.metadata.keys() - excluded.keys()), excluded


def insert(
    conn: psycopg.Connection, nid: str, meta: Dict[str, Any], doc: Dict[str, Any], org_id: str
) -> None:
    if not meta["consent_given"]:
        raise SystemExit(f"{nid} has no consent and must not be imported.")
    if not meta["date_collected"] == meta["consent_timestamp"] == doc["created_at"]:
        raise SystemExit(f"{nid} has different dates in the two files.")
    legacy_rule = doc["discourse_stance"] == LEGACY_STANCE
    origin = classify(meta, doc["narrative"])
    database.insert_narrative(
        conn,
        nid,
        {**meta, "age_band": AGE_BAND_DASHES.get(meta["age_band"], meta["age_band"])},
        {**doc, "discourse_stance": "Needs review" if legacy_rule else doc["discourse_stance"]},
        origin=origin,
        org_id=None if origin in database.SYNTHETIC else org_id,
        source="legacy_import",
        collected_at=datetime.fromisoformat(meta["date_collected"]),
        stance_source="legacy_rule" if legacy_rule else "lexicon_v1",
        is_legacy=True,
    )


def compare(row: Dict[str, Any], meta: Dict[str, Any], doc: Dict[str, Any]) -> List[str]:
    """Names of fields in the stored row that differ from the source files."""
    analysis = row["analysis"]
    pairs = {
        "gender": (row["gender"], meta["gender"]),
        "sub_county": (row["sub_county"], meta["sub_county"]),
        "source_org": (row["source_org"], meta["source_org"]),
        # The only permitted change is the dash.
        "age_band": (row["age_band"].replace("–", "-"), meta["age_band"].replace("–", "-")),
        "collected_at": (row["collected_at"].isoformat(), meta["date_collected"]),
        "granted_at": (row["granted_at"].isoformat(), meta["consent_timestamp"]),
        "text": (row["body"], doc["narrative"]),
        "language": (row["language"], doc["language"]),
        "label": (row["label"], doc["label"]),
        "prediction_label": (row["prediction_label"], doc["prediction_label"]),
        "prediction_score": (row["prediction_score"], doc["prediction_score"]),
        "confidence_breakdown": (analysis["confidence_breakdown"], doc["confidence_breakdown"]),
        "detected_markers": (analysis["detected_markers"], doc["detected_markers"]),
        "cultural_context_notes": (analysis["cultural_context_notes"], doc["cultural_context_notes"]),
        "stance": (
            LEGACY_STANCE if row["stance_source"] == "legacy_rule" else row["stance"],
            doc["discourse_stance"],
        ),
        "legacy_rule_needs_review": (
            row["stance_source"] == "legacy_rule", row["stance"] == "Needs review",
        ),
    }
    return [name for name, (stored, source) in pairs.items() if stored != source]


def verify(conn: psycopg.Connection, data: LegacyData, imported: List[str]) -> Dict[str, Any]:
    """Reads everything back and compares it with the source. Raises SystemExit on any difference."""
    rows = conn.execute(
        """
        SELECT n.id::text AS nid, n.*, c.*, e.occurred_at AS granted_at
        FROM narratives n
        JOIN narrative_contents c ON c.narrative_id = n.id
        JOIN consent_events e ON e.narrative_id = n.id AND e.event = 'granted'
        """
    ).fetchall()
    different = {
        r["nid"]: fields
        for r in rows
        if (fields := compare(r, data.metadata[r["nid"]], data.docs[r["nid"]]))
    }
    counts = conn.execute(
        """
        SELECT (SELECT count(*) FROM narratives) AS narratives,
               (SELECT count(*) FROM narrative_contents) AS contents,
               (SELECT count(*) FROM consent_events WHERE event = 'granted') AS granted,
               (SELECT count(*) FROM consent_events WHERE event = 'withdrawn') AS withdrawn,
               (SELECT count(*) FROM narratives WHERE is_synthetic) AS synthetic,
               (SELECT count(*) FROM narratives n FULL JOIN narrative_contents c ON c.narrative_id = n.id
                 WHERE n.id IS NULL OR c.narrative_id IS NULL) AS orphans
        """
    ).fetchone()
    expected = len(imported)
    if (
        different
        or sorted(r["nid"] for r in rows) != imported
        or not counts["narratives"] == counts["contents"] == counts["granted"] == expected
        or counts["withdrawn"]
        or counts["orphans"]
    ):
        raise SystemExit(f"Verification failed. Counts: {counts}. Fields that differ: {different}")
    return {
        "counts": counts,
        "origin": dict(sorted(Counter(r["origin"] for r in rows).items())),
        "stance": dict(sorted(Counter(r["stance"] for r in rows).items())),
        "stance_source": dict(sorted(Counter(r["stance_source"] for r in rows).items())),
        "fields_compared_per_record": 16,
        "records_with_differences": 0,
    }


# What must be identical between the reviewed dry run and the real import.
APPROVED_KEYS = ("source", "excluded", "unverified_ids", "result")


def migrate(data: LegacyData, db_name: str, approved: Dict[str, Any] | None) -> Dict[str, Any]:
    """Imports and verifies. Commits only if `approved` matches; otherwise rolls back."""
    imported, excluded = split(data)
    with psycopg.connect(
        host=settings.POSTGRES_HOST,
        port=settings.POSTGRES_PORT,
        dbname=db_name,
        user=settings.POSTGRES_APP_USER,
        password=settings.POSTGRES_APP_PASSWORD,
        options="-c timezone=UTC",
        row_factory=psycopg.rows.dict_row,
    ) as conn:
        conn.execute("LOCK TABLE narratives IN EXCLUSIVE MODE")
        if conn.execute(
            "SELECT EXISTS (SELECT 1 FROM narratives) OR EXISTS (SELECT 1 FROM consent_events) AS used"
        ).fetchone()["used"]:
            raise SystemExit(f"{db_name} already contains data. Stopping.")
        org_id = conn.execute(
            "SELECT id::text FROM organizations WHERE slug = 'default'"
        ).fetchone()["id"]
        for nid in imported:
            insert(conn, nid, data.metadata[nid], data.docs[nid], org_id)
        # Rules that PostgreSQL normally checks at commit are checked now, so dry runs cover them.
        conn.execute("SET CONSTRAINTS ALL IMMEDIATE")
        report = {
            "source": {
                "digest": data.digest(),
                "metadata": len(data.metadata),
                "texts": len(data.docs),
                "distinct_ids": len(data.metadata.keys() | data.docs.keys()),
            },
            "excluded": dict(sorted(excluded.items())),
            "result": verify(conn, data, imported),
            "unverified_ids": sorted(
                nid for nid in imported
                if classify(data.metadata[nid], data.docs[nid]["narrative"]) == database.UNVERIFIED
            ),
        }
        if approved is not None:
            for key in APPROVED_KEYS:
                if report[key] != approved.get(key):
                    raise SystemExit(f"'{key}' differs from the approved report. Nothing was imported.")
            conn.commit()
        else:
            conn.rollback()
        report = {"database": db_name, "applied": approved is not None, **report}
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--sqlite", type=Path, required=True)
    parser.add_argument("--json", type=Path, required=True)
    parser.add_argument("--database", required=True)
    parser.add_argument("--report", type=Path, help="also write the report to this file")
    parser.add_argument("--apply", action="store_true", help="keep the result instead of rolling back")
    parser.add_argument("--approved-report", type=Path)
    args = parser.parse_args()
    if args.apply != bool(args.approved_report):
        parser.error("--apply and --approved-report must be used together")

    approved = json.loads(args.approved_report.read_text()) if args.apply else None
    try:
        report = migrate(read_legacy(args.sqlite, args.json), args.database, approved)
    except psycopg.Error as exc:
        sys.exit(f"Nothing was imported: {exc}")
    text = json.dumps(report, indent=2, ensure_ascii=False)
    if args.report:
        with os.fdopen(os.open(args.report, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600), "w") as f:
            f.write(text)
    print(text)
    print("\nIMPORTED." if args.apply else "\nDRY RUN: everything was rolled back.")


if __name__ == "__main__":
    main()

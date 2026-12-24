"""
PostgreSQL storage for narratives and consent events.

A narrative is one row in `narratives` (who and where) and one in `narrative_contents` (text and
analysis). Every save and every withdrawal is a single transaction, so either all of it happens
or none of it does. See migrations/versions/0001_initial.py for the rules the database enforces.
"""

import logging
import uuid
from contextlib import contextmanager
from datetime import datetime
from typing import Any, Dict, Iterator, List, Optional, Sequence

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool, PoolTimeout

from .config import settings

logger = logging.getLogger("db_service")

STARTUP_TIMEOUT_SECONDS = 30
REQUEST_TIMEOUT_SECONDS = 5

FIELD = "field"
UNVERIFIED = "unverified"
GENERATED_SAMPLE = "generated_sample"
AUTOMATED_TEST = "automated_test"
SYNTHETIC = (GENERATED_SAMPLE, AUTOMATED_TEST)
# Nobody has confirmed what unverified records are, so they are shown but never evaluated.
SHOWN = (FIELD, UNVERIFIED)
EVALUATED = (FIELD,)

# Parts of an analysis that are only displayed, never filtered on.
_ANALYSIS_KEYS = ("confidence_breakdown", "detected_markers", "cultural_context_notes")

_pool: Optional[ConnectionPool] = None


class StorageError(RuntimeError):
    """PostgreSQL is unavailable or refused the operation. The API answers 503 (see main.py)."""


def open_pool() -> None:
    """Connects to PostgreSQL. Raises StorageError if it is not usable within 30 seconds."""
    global _pool
    pool = ConnectionPool(
        kwargs={
            "host": settings.POSTGRES_HOST,
            "port": settings.POSTGRES_PORT,
            "dbname": settings.POSTGRES_DB,
            "user": settings.POSTGRES_APP_USER,
            "password": settings.POSTGRES_APP_PASSWORD,
            "connect_timeout": REQUEST_TIMEOUT_SECONDS,
            "options": "-c timezone=UTC -c statement_timeout=30s",
            "row_factory": dict_row,
        },
        min_size=1,
        max_size=10,
        timeout=REQUEST_TIMEOUT_SECONDS,
        # Replaces connections that died, e.g. after a PostgreSQL restart.
        check=ConnectionPool.check_connection,
        open=False,
    )
    where = f"{settings.POSTGRES_HOST}:{settings.POSTGRES_PORT}/{settings.POSTGRES_DB}"
    try:
        pool.open()
        pool.wait(timeout=STARTUP_TIMEOUT_SECONDS)
        with pool.connection() as conn:
            conn.execute("SELECT 1 FROM narratives LIMIT 1")
    except PoolTimeout as exc:
        pool.close()
        raise StorageError(f"PostgreSQL at {where} is not reachable") from exc
    except psycopg.Error as exc:
        pool.close()
        raise StorageError(
            f"PostgreSQL at {where} is not set up ({exc}). Run: python -m app.setup_database"
        ) from exc
    _pool = pool
    logger.info("Connected to PostgreSQL at %s.", where)


def close_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def transaction() -> Iterator[psycopg.Connection]:
    """A pooled connection. Commits at the end of the block, rolls back on any error."""
    if _pool is None:
        raise StorageError("The database connection is not open")
    try:
        with _pool.connection() as conn:
            yield conn
    except (psycopg.Error, PoolTimeout) as exc:
        raise StorageError(str(exc)) from exc


def ping() -> None:
    with transaction() as conn:
        conn.execute("SELECT 1")


def insert_narrative(
    conn: psycopg.Connection,
    narrative_id: str,
    metadata: Dict[str, Any],
    doc: Dict[str, Any],
    *,
    origin: str,
    source: str,
    collected_at: Optional[datetime] = None,
    stance_source: str = "lexicon_v2",
    is_legacy: bool = False,
) -> None:
    """Adds one narrative with its text and consent event to the caller's transaction."""
    row = {
        **metadata,
        **doc,
        "id": narrative_id,
        "origin": origin,
        "source": source,
        "is_legacy": is_legacy,
        "collected_at": collected_at,
        "stance_source": stance_source,
        "analysis": Jsonb({k: doc[k] for k in _ANALYSIS_KEYS if k in doc}),
    }
    conn.execute(
        """
        INSERT INTO narratives
            (id, age_band, gender, sub_county, source_org, origin, is_legacy, collected_at)
        VALUES (%(id)s, %(age_band)s, %(gender)s, %(sub_county)s, %(source_org)s, %(origin)s,
                %(is_legacy)s, COALESCE(%(collected_at)s, now()))
        """,
        row,
    )
    conn.execute(
        """
        INSERT INTO narrative_contents
            (narrative_id, body, language, label, prediction_label, prediction_score,
             stance, stance_source, analysis)
        VALUES (%(id)s, %(narrative)s, %(language)s, %(label)s, %(prediction_label)s,
                %(prediction_score)s, %(discourse_stance)s, %(stance_source)s, %(analysis)s)
        """,
        row,
    )
    conn.execute(
        """
        INSERT INTO consent_events (narrative_id, event, occurred_at, source)
        VALUES (%(id)s, 'granted', COALESCE(%(collected_at)s, now()), %(source)s)
        """,
        row,
    )


def save_narrative_records_bulk(
    records: List[Dict[str, Any]], *, origin: str = FIELD, source: str = "api"
) -> List[str]:
    """Saves {"metadata": {...}, "narrative_doc": {...}} items: all of them, or none on failure."""
    ids = [str(uuid.uuid4()) for _ in records]
    with transaction() as conn:
        for narrative_id, item in zip(ids, records):
            insert_narrative(
                conn, narrative_id, item["metadata"], item["narrative_doc"],
                origin=origin, source=source,
            )
    return ids


def save_narrative_record(metadata: Dict[str, Any], narrative_doc: Dict[str, Any]) -> str:
    return save_narrative_records_bulk([{"metadata": metadata, "narrative_doc": narrative_doc}])[0]


def delete_narrative_record(narrative_id: str) -> bool:
    """
    Withdraws consent: deletes the narrative with its text and logs the withdrawal, all or nothing.
    Returns False if there is no such narrative.
    """
    try:
        narrative_id = str(uuid.UUID(narrative_id))
    except ValueError:
        return False
    with transaction() as conn:
        # A second request for the same ID waits here for the first, then finds no row.
        if not conn.execute("DELETE FROM narratives WHERE id = %s", (narrative_id,)).rowcount:
            return False
        conn.execute(
            "INSERT INTO consent_events (narrative_id, event, source) VALUES (%s, 'withdrawn', 'api')",
            (narrative_id,),
        )
    return True


def get_records(origins: Sequence[str] = SHOWN) -> List[Dict[str, Any]]:
    """Narratives of the given origins, newest first."""
    with transaction() as conn:
        rows = conn.execute(
            """
            SELECT n.id::text AS narrative_id, n.age_band, n.gender, n.sub_county, n.source_org,
                   n.origin, n.is_synthetic, n.collected_at, c.body AS narrative, c.language,
                   c.label, c.prediction_label, c.prediction_score,
                   c.stance AS discourse_stance, c.analysis
            FROM narratives n JOIN narrative_contents c ON c.narrative_id = n.id
            WHERE n.origin = ANY(%s)
            ORDER BY n.collected_at DESC, n.id
            """,
            (list(origins),),
        ).fetchall()
    for r in rows:
        analysis = r.pop("analysis")
        r["date_collected"] = r.pop("collected_at").isoformat()
        r["consent_given"] = True  # withdrawing consent deletes the row
        r["detected_markers"] = analysis.get("detected_markers", [])
        r["cultural_context_notes"] = analysis.get("cultural_context_notes", "")
    return rows


def get_consents() -> List[Dict[str, Any]]:
    """The consent behind every stored narrative, whatever its origin, newest first."""
    with transaction() as conn:
        rows = conn.execute(
            """
            SELECT n.id::text AS narrative_id, n.source_org, e.occurred_at, e.source
            FROM narratives n
            JOIN consent_events e ON e.narrative_id = n.id AND e.event = 'granted'
            ORDER BY e.occurred_at DESC, n.id
            """
        ).fetchall()
    for r in rows:
        r["occurred_at"] = r["occurred_at"].isoformat()
    return rows

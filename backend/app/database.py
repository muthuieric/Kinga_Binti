"""
PostgreSQL storage for narratives and consent events.

A narrative is one row in `narratives` (who and where) and one in `narrative_contents` (text and
analysis). Every save and every withdrawal is a single transaction, so either all of it happens
or none of it does. See migrations/versions/0001_initial.py for the rules the database enforces.
"""

import logging
import re
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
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


@dataclass(frozen=True)
class User:
    """Whoever sent the current request."""

    id: str
    org_id: str
    role: str
    must_change_password: bool
    ip: Optional[str]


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
            conn.execute("SELECT 1 FROM narratives, users, lexicon_terms, jobs LIMIT 1")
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


def audit(
    conn: psycopg.Connection,
    action: str,
    user: Optional[User] = None,
    resource_type: Optional[str] = None,
    resource_id: Optional[str] = None,
    *,
    actor_id: Optional[str] = None,
    org_id: Optional[str] = None,
    ip: Optional[str] = None,
) -> None:
    """Logs an action in the caller's transaction. IDs only: never text, emails or tokens."""
    if user:
        actor_id, org_id, ip = user.id, user.org_id, user.ip
    conn.execute(
        """
        INSERT INTO audit_logs
            (actor_user_id, action, resource_type, resource_id, org_id, ip_address)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (actor_id, action, resource_type, resource_id, org_id, ip),
    )


def log_action(user: User, action: str, resource_type: Optional[str] = None) -> None:
    with transaction() as conn:
        audit(conn, action, user, resource_type)


def find_session_user(user_id: str, session_id: str, ip: Optional[str]) -> Optional[User]:
    """The user, if active and if that session has not ended."""
    with transaction() as conn:
        row = conn.execute(
            """
            SELECT u.id::text, u.org_id::text, u.role::text, u.must_change_password
            FROM users u
            WHERE u.id = %s AND u.is_active AND EXISTS (
                SELECT 1 FROM refresh_tokens t
                WHERE t.family_id = %s AND t.user_id = u.id
                  AND t.revoked_at IS NULL AND t.expires_at > now())
            """,
            (user_id, session_id),
        ).fetchone()
    return User(**row, ip=ip) if row else None


# Which narratives a user may see: those of their organization, for field workers only their own.
# Samples without an organization contain no real data and are shown to everyone who asks for them.
_VISIBLE = """
    ((n.org_id = %(org_id)s AND (%(role)s <> 'field_worker' OR n.created_by_user_id = %(id)s))
     OR (n.org_id IS NULL AND n.is_synthetic))
"""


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
    org_id: Optional[str] = None,
    created_by: Optional[str] = None,
) -> None:
    """Adds one narrative with its text and consent event to the caller's transaction."""
    row = {
        **metadata,
        **doc,
        "id": narrative_id,
        "origin": origin,
        "source": source,
        "is_legacy": is_legacy,
        "org_id": org_id,
        "created_by": created_by,
        "collected_at": collected_at,
        "stance_source": stance_source,
        "analysis": Jsonb({k: doc[k] for k in _ANALYSIS_KEYS if k in doc}),
    }
    conn.execute(
        """
        INSERT INTO narratives
            (id, age_band, gender, sub_county, source_org, origin, is_legacy, collected_at,
             org_id, created_by_user_id)
        VALUES (%(id)s, %(age_band)s, %(gender)s, %(sub_county)s, %(source_org)s, %(origin)s,
                %(is_legacy)s, COALESCE(%(collected_at)s, now()), %(org_id)s, %(created_by)s)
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
    records: List[Dict[str, Any]], *, user: User, origin: str = FIELD, source: str = "api"
) -> List[str]:
    """Saves {"metadata": {...}, "narrative_doc": {...}} items: all of them, or none on failure."""
    ids = [str(uuid.uuid4()) for _ in records]
    with transaction() as conn:
        for narrative_id, item in zip(ids, records):
            insert_narrative(
                conn, narrative_id, item["metadata"], item["narrative_doc"],
                origin=origin, source=source, org_id=user.org_id, created_by=user.id,
            )
            audit(conn, "narrative_created", user, "narrative", narrative_id)
    return ids


class NarrativeWithdrawn(RuntimeError):
    """Consent for this ID was withdrawn, so it must never be stored again."""


class NarrativeIdTaken(RuntimeError):
    """The ID belongs to another user's narrative, or to another text."""


def _lock_narrative(conn: psycopg.Connection, narrative_id: str) -> None:
    """Uploads and withdrawals of one ID wait for each other until the transaction ends."""
    conn.execute(
        "SELECT pg_advisory_xact_lock(hashtext('narratives'), hashtext(%s))", (narrative_id,)
    )


def save_narrative_record(
    metadata: Dict[str, Any],
    narrative_doc: Dict[str, Any],
    *,
    user: User,
    narrative_id: Optional[str] = None,
    recorded_at: Optional[datetime] = None,
) -> Optional[Dict[str, Any]]:
    """
    Stores a narrative once, however often it is sent. Returns None if it is new, or the analysis
    that was stored the first time. Withdrawn IDs are always refused.
    """
    narrative_id = narrative_id or str(uuid.uuid4())
    with transaction() as conn:
        _lock_narrative(conn, narrative_id)
        withdrawn = conn.execute(
            "SELECT 1 FROM consent_events WHERE narrative_id = %s AND event = 'withdrawn'",
            (narrative_id,),
        ).fetchone()
        if withdrawn:
            raise NarrativeWithdrawn
        stored = conn.execute(
            """
            SELECT n.org_id = %s AND n.created_by_user_id = %s AND c.body = %s AS same,
                   c.prediction_label, c.prediction_score, c.stance AS discourse_stance, c.analysis
            FROM narratives n JOIN narrative_contents c ON c.narrative_id = n.id WHERE n.id = %s
            """,
            (user.org_id, user.id, narrative_doc["narrative"], narrative_id),
        ).fetchone()
        if stored:
            if not stored.pop("same"):
                raise NarrativeIdTaken
            return {**stored.pop("analysis"), **stored}
        # A phone's clock can be wrong, but nothing was recorded in the future.
        now = datetime.now(timezone.utc)
        insert_narrative(
            conn, narrative_id, metadata, narrative_doc, origin=FIELD, source="api",
            collected_at=min(recorded_at, now) if recorded_at else None,
            org_id=user.org_id, created_by=user.id,
        )
        audit(conn, "narrative_created", user, "narrative", narrative_id)
    return None


def delete_narrative_record(narrative_id: str, user: User) -> bool:
    """
    Withdraws consent: deletes the narrative with its text and logs the withdrawal, all or nothing.
    Returns False if there is no such narrative that the user may withdraw.
    """
    try:
        narrative_id = str(uuid.UUID(narrative_id))
    except ValueError:
        return False
    with transaction() as conn:
        # A second request for the same ID waits here for the first, then finds no row.
        _lock_narrative(conn, narrative_id)
        if not conn.execute(
            """
            DELETE FROM narratives WHERE id = %s AND org_id = %s
              AND (%s <> 'field_worker' OR created_by_user_id = %s)
            """,
            (narrative_id, user.org_id, user.role, user.id),
        ).rowcount:
            return False
        conn.execute(
            "INSERT INTO consent_events (narrative_id, event, source) VALUES (%s, 'withdrawn', 'api')",
            (narrative_id,),
        )
        audit(conn, "consent_withdrawn", user, "narrative", narrative_id)
    return True


def _contains(text: str) -> str:
    """An ILIKE pattern for the literal text."""
    return "%" + re.sub(r"([\\%_])", r"\\\1", text) + "%"


def get_records(
    user: User,
    origins: Sequence[str] = SHOWN,
    *,
    language: Optional[str] = None,
    sub_county: Optional[str] = None,
    category: Optional[str] = None,
    search: Optional[str] = None,
    limit: Optional[int] = None,
    offset: int = 0,
) -> List[Dict[str, Any]]:
    """
    Narratives of the given origins that the user may see, newest first.

    `search` looks for a piece of the text or of the ID, with or without "KB-NAR-".
    """
    params: Dict[str, Any] = {
        "origins": list(origins), "org_id": user.org_id, "role": user.role, "id": user.id,
        "limit": limit, "offset": offset,
    }
    filters = ""
    for column, value in (
        ("c.language", language), ("n.sub_county", sub_county), ("c.prediction_label", category)
    ):
        if value:
            name = column.split(".")[1]
            filters += f" AND lower({column}) = lower(%({name})s)"
            params[name] = value
    if search:
        filters += " AND (c.body ILIKE %(search)s OR 'KB-NAR-' || n.id::text ILIKE %(search)s)"
        params["search"] = _contains(search)
    with transaction() as conn:
        rows = conn.execute(
            """
            SELECT n.id::text AS narrative_id, n.age_band, n.gender, n.sub_county, n.source_org,
                   n.origin, n.is_synthetic, n.collected_at, c.body AS narrative, c.language,
                   c.label, c.prediction_label, c.prediction_score,
                   c.stance AS discourse_stance, c.analysis
            FROM narratives n JOIN narrative_contents c ON c.narrative_id = n.id
            WHERE n.origin = ANY(%(origins)s) AND """ + _VISIBLE + filters + """
            ORDER BY n.collected_at DESC, n.id
            LIMIT %(limit)s OFFSET %(offset)s
            """,
            params,
        ).fetchall()
    for r in rows:
        analysis = r.pop("analysis")
        r["date_collected"] = r.pop("collected_at").isoformat()
        r["consent_given"] = True  # withdrawing consent deletes the row
        r["detected_markers"] = analysis.get("detected_markers", [])
        r["cultural_context_notes"] = analysis.get("cultural_context_notes", "")
    return rows


def get_narrative_text(narrative_id: str, user: User) -> Optional[Dict[str, Any]]:
    """Text and language of one narrative, or None if the user may not see it."""
    with transaction() as conn:
        row = conn.execute(
            """
            SELECT c.body AS narrative, c.language
            FROM narratives n JOIN narrative_contents c ON c.narrative_id = n.id
            WHERE n.id = %(narrative_id)s AND """ + _VISIBLE,
            {"narrative_id": narrative_id, "org_id": user.org_id, "role": user.role, "id": user.id},
        ).fetchone()
        if row:
            audit(conn, "narrative_analysed", user, "narrative", narrative_id)
    return row


def get_consents(user: User) -> List[Dict[str, Any]]:
    """The consent behind every narrative of the user's organization, newest first."""
    with transaction() as conn:
        rows = conn.execute(
            """
            SELECT n.id::text AS narrative_id, n.source_org, e.occurred_at, e.source
            FROM narratives n
            JOIN consent_events e ON e.narrative_id = n.id AND e.event = 'granted'
            WHERE n.org_id = %s
            ORDER BY e.occurred_at DESC, n.id
            """,
            (user.org_id,),
        ).fetchall()
    for r in rows:
        r["occurred_at"] = r["occurred_at"].isoformat()
    return rows


def get_lexicon_terms() -> List[Dict[str, Any]]:
    """The terms that admins added, oldest first."""
    with transaction() as conn:
        return conn.execute(
            "SELECT language, category, term, meaning, weight FROM lexicon_terms ORDER BY id"
        ).fetchall()


def add_lexicon_term(term: Dict[str, Any], user: User) -> bool:
    """False if an admin already added this term."""
    with transaction() as conn:
        row = conn.execute(
            """
            INSERT INTO lexicon_terms (language, category, term, meaning, weight, added_by_user_id)
            VALUES (%(language)s, %(category)s, %(term)s, %(meaning)s, %(weight)s, %(user_id)s)
            ON CONFLICT (language, category, lower(term)) DO NOTHING RETURNING id::text
            """,
            {**term, "user_id": user.id},
        ).fetchone()
        if row:
            audit(conn, "lexicon_term_added", user, "lexicon", row["id"])
    return row is not None

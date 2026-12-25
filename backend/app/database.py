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
from datetime import date, datetime, timezone
from typing import Any, Dict, Iterator, List, Optional, Sequence, Tuple

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool, PoolTimeout

from . import consent_log
from .config import settings
from .schemas import NOT_SURE, REVIEW_STATES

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

# The label column accepts only the four categories. Until a migration adds "Not sure" to it, such a
# narrative has "None" there and this mark next to its analysis. Read labels through _LABEL only.
NOT_SURE_MARK = "label_not_sure"
_LABEL = f"CASE WHEN c.analysis ? '{NOT_SURE_MARK}' THEN '{NOT_SURE}' ELSE c.label END"

# What a person said the narrative is about: the reviewer if there was one, else whoever recorded it.
# Needs the review joined as `v`.
HUMAN_LABEL = f"COALESCE(v.label, {_LABEL})"
# `a` are the independent answers of reviewers, see migration 0007.
_REVIEW = """
    LEFT JOIN narrative_reviews v ON v.narrative_id = n.id
    LEFT JOIN LATERAL (
        SELECT count(*) AS n, COALESCE(bool_or(reviewer_user_id = %(id)s), false) AS mine
        FROM review_answers WHERE narrative_id = n.id
    ) a ON true
"""
# For other reviewers, a story with one answer looks like one without any, so that the second answer
# is given without knowing of the first. Whatever hides something until a review goes by this.
_NEEDS_SECOND = "(%(role)s = 'reviewer' AND a.n = 1 AND NOT a.mine)"
_REVIEW_STATUS = f"CASE WHEN {_NEEDS_SECOND} THEN 'waiting' ELSE COALESCE(v.status, 'waiting') END"

# Days start at midnight where the narratives are recorded.
TIME_ZONE = "Africa/Nairobi"

# Parts of an analysis that are only displayed, never filtered on.
_ANALYSIS_KEYS = ("confidence_breakdown", "detected_markers", "cultural_context_notes", "engine")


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
            conn.execute("SELECT 1 FROM narratives, users, lexicon_terms, jobs, narrative_reviews, review_answers LIMIT 1")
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
    details: Optional[Dict[str, Any]] = None,
) -> None:
    """
    Logs an action in the caller's transaction. IDs, counts and settings only: never narrative
    text, what someone searched for, emails or tokens.
    """
    if user:
        actor_id, org_id, ip = user.id, user.org_id, user.ip
    conn.execute(
        """
        INSERT INTO audit_logs
            (actor_user_id, action, resource_type, resource_id, org_id, ip_address, details)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        (actor_id, action, resource_type, resource_id, org_id, ip, details and Jsonb(details)),
    )


def log_action(
    user: User, action: str, resource_type: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
) -> None:
    with transaction() as conn:
        audit(conn, action, user, resource_type, details=details)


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


# What the consent log says about a narrative. Needs `n`, and the events `g` and `w` joined below.
_CONSENT_STATUS = """
    CASE WHEN w.id IS NOT NULL THEN 'withdrawn'
         WHEN g.id IS NULL THEN 'no_record'
         WHEN n.is_synthetic THEN 'synthetic'  -- there is no narrator who could consent
         WHEN g.source = 'legacy_import' THEN 'legacy_import'  -- as stated in the old files
         ELSE 'granted' END
"""


def _consent_events(narrative_id: str) -> str:
    return f"""
        LEFT JOIN consent_events g ON g.narrative_id = {narrative_id} AND g.event = 'granted'
        LEFT JOIN consent_events w ON w.narrative_id = {narrative_id} AND w.event = 'withdrawn'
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
    not_sure = doc["label"] == NOT_SURE
    analysis = {k: doc[k] for k in _ANALYSIS_KEYS if k in doc}
    row = {
        **metadata,
        **doc,
        "label": "None" if not_sure else doc["label"],
        "id": narrative_id,
        "origin": origin,
        "is_legacy": is_legacy,
        "org_id": org_id,
        "created_by": created_by,
        "collected_at": collected_at,
        "stance_source": stance_source,
        "analysis": Jsonb({**analysis, NOT_SURE_MARK: True} if not_sure else analysis),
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
    consent_log.add_event(
        conn, narrative_id, consent_log.GRANTED, source=source, org_id=org_id,
        occurred_at=collected_at,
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
        consent_log.add_event(
            conn, narrative_id, consent_log.WITHDRAWN, source="api", org_id=user.org_id
        )
        audit(conn, "consent_withdrawn", user, "narrative", narrative_id)
    return True


def _contains(text: str) -> str:
    """An ILIKE pattern for the literal text."""
    return "%" + re.sub(r"([\\%_])", r"\\\1", text) + "%"


@dataclass(frozen=True)
class Filters:
    """Which narratives to list, count or export. All that are set must match."""

    language: Optional[str] = None
    sub_county: Optional[str] = None
    category: Optional[str] = None  # what the keywords suggest
    label: Optional[str] = None  # what a person chose
    review_status: Optional[str] = None  # "waiting" or the status of the review
    date_from: Optional[date] = None
    date_to: Optional[date] = None  # including that day
    search: Optional[str] = None  # a piece of the text or of the ID, with or without "KB-NAR-"


_DAY = f"(n.collected_at AT TIME ZONE '{TIME_ZONE}')::date"
_CONDITIONS = {
    "language": "lower(c.language) = lower(%(language)s)",
    "sub_county": "lower(n.sub_county) = lower(%(sub_county)s)",
    # What this finds would give the guess away, so reviewers find only stories with a review.
    "category": "lower(c.prediction_label) = lower(%(category)s)"
                f" AND (%(role)s <> 'reviewer' OR {_REVIEW_STATUS} <> 'waiting')",
    # The same for the label that was chosen when the narrative was recorded.
    "label": f"{HUMAN_LABEL} = %(label)s"
             f" AND (%(role)s <> 'reviewer' OR {_REVIEW_STATUS} <> 'waiting')",
    "review_status": f"{_REVIEW_STATUS} = %(review_status)s",
    "date_from": f"{_DAY} >= %(date_from)s",
    "date_to": f"{_DAY} <= %(date_to)s",
    "search": "(c.body ILIKE %(search)s OR 'KB-NAR-' || n.id::text ILIKE %(search)s)",
}


def _matching(user: User, origins: Sequence[str], filters: Filters) -> Tuple[str, Dict[str, Any]]:
    """FROM and WHERE for the narratives that match and that the user may see."""
    chosen = {name: value for name, value in vars(filters).items() if value}
    params = {
        **chosen, "origins": list(origins), "org_id": user.org_id, "role": user.role, "id": user.id,
    }
    if filters.search:
        params["search"] = _contains(filters.search)
    where = " AND ".join(["n.origin = ANY(%(origins)s)", _VISIBLE, *(_CONDITIONS[n] for n in chosen)])
    return f"""
        FROM narratives n JOIN narrative_contents c ON c.narrative_id = n.id {_REVIEW}
        {_consent_events("n.id")}
        WHERE {where}
    """, params


def get_records(
    user: User,
    origins: Sequence[str] = SHOWN,
    filters: Filters = Filters(),
    *,
    limit: Optional[int] = None,
    offset: int = 0,
) -> List[Dict[str, Any]]:
    """Narratives of the given origins that the user may see, newest first."""
    matching, params = _matching(user, origins, filters)
    with transaction() as conn:
        rows = conn.execute(
            """
            SELECT n.id::text AS narrative_id, n.age_band, n.gender, n.sub_county, n.source_org,
                   n.origin, n.is_synthetic, n.collected_at, c.body AS narrative, c.language,
                   """ + _LABEL + """ AS label, c.prediction_label, c.prediction_score,
                   c.stance AS discourse_stance, c.analysis,
                   """ + _CONSENT_STATUS + """ AS consent_status,
                   """ + _REVIEW_STATUS + """ AS review_status,
                   v.label AS review_label, v.stance AS review_stance
            """ + matching + """
            ORDER BY n.collected_at DESC, n.id
            LIMIT %(limit)s OFFSET %(offset)s
            """,
            {**params, "limit": limit, "offset": offset},
        ).fetchall()
    for r in rows:
        analysis = r.pop("analysis")
        r["date_collected"] = r.pop("collected_at").isoformat()
        r["consent_given"] = r["consent_status"] in ("granted", "legacy_import")
        r["detected_markers"] = analysis.get("detected_markers", [])
        r["cultural_context_notes"] = analysis.get("cultural_context_notes", "")
        r["engine"] = analysis.get("engine", "keywords")  # older ones do not say
    return rows


def count_records(user: User, origins: Sequence[str], filters: Filters) -> int:
    matching, params = _matching(user, origins, filters)
    with transaction() as conn:
        return conn.execute("SELECT count(*) AS n" + matching, params).fetchone()["n"]


def count_reviews(user: User, origins: Sequence[str] = SHOWN) -> Dict[str, int]:
    """How many narratives are waiting, verified, corrected and flagged."""
    matching, params = _matching(user, origins, Filters())
    with transaction() as conn:
        rows = conn.execute(
            f"SELECT {_REVIEW_STATUS} AS status, count(*) AS n {matching} GROUP BY 1", params
        ).fetchall()
    return {**dict.fromkeys(REVIEW_STATES, 0), **{r["status"]: r["n"] for r in rows}}


class NotReviewedYet(RuntimeError):
    """A reviewer asked for the analysis of a narrative that nobody has reviewed."""


def get_narrative_text(narrative_id: str, user: User) -> Optional[Dict[str, Any]]:
    """
    Text and language of one narrative for an analysis, or None if the user may not see it.
    Raises NotReviewedYet for reviewers, who decide for themselves before they see a guess.
    """
    with transaction() as conn:
        row = conn.execute(
            """
            SELECT c.body AS narrative, c.language, """ + _REVIEW_STATUS + """ AS review_status
            FROM narratives n JOIN narrative_contents c ON c.narrative_id = n.id """ + _REVIEW + """
            WHERE n.id = %(narrative_id)s AND """ + _VISIBLE,
            {"narrative_id": narrative_id, "org_id": user.org_id, "role": user.role, "id": user.id},
        ).fetchone()
        if row:
            if user.role == "reviewer" and row["review_status"] == "waiting":
                raise NotReviewedYet
            audit(conn, "narrative_analysed", user, "narrative", narrative_id)
    return row


def get_answer_pairs(user: User, origins: Sequence[str] = EVALUATED) -> List[Dict[str, Any]]:
    """Both answers to every narrative of the organization that two reviewers have answered."""
    with transaction() as conn:
        return conn.execute(
            """
            SELECT f.label AS label_1, f.stance AS stance_1, s.label AS label_2, s.stance AS stance_2
            FROM narratives n
            JOIN review_answers f ON f.narrative_id = n.id AND f.position = 1
            JOIN review_answers s ON s.narrative_id = n.id AND s.position = 2
            WHERE n.org_id = %s AND n.origin = ANY(%s)
            """,
            (user.org_id, list(origins)),
        ).fetchall()


def get_review_status(narrative_id: str, user: User) -> Optional[str]:
    """"waiting" or the status of the review, or None if the user may not see the narrative."""
    with transaction() as conn:
        row = conn.execute(
            "SELECT " + _REVIEW_STATUS + " AS status FROM narratives n " + _REVIEW
            + " WHERE n.id = %(narrative_id)s AND " + _VISIBLE,
            {"narrative_id": narrative_id, "org_id": user.org_id, "role": user.role, "id": user.id},
        ).fetchone()
    return row["status"] if row else None


# Every narrative of the organization, also those that were deleted after a withdrawal.
_CONSENT_IDS = """
    (SELECT id FROM narratives WHERE org_id = %(org_id)s
     UNION SELECT narrative_id FROM consent_events WHERE org_id = %(org_id)s) i
"""


def get_consents(user: User, limit: int, offset: int) -> Tuple[int, List[Dict[str, Any]]]:
    """
    How many narratives of the user's organization the consent log has, and one page of them,
    newest first. Withdrawn
    narratives are deleted, so only their ID and times are left. Events from before 0005 have no
    organization of their own and are found through their narrative.
    """
    with transaction() as conn:
        total = conn.execute(
            "SELECT count(*) AS n FROM " + _CONSENT_IDS, {"org_id": user.org_id}
        ).fetchone()["n"]
        rows = conn.execute(
            """
            SELECT i.id::text AS narrative_id, """ + _CONSENT_STATUS + """ AS status,
                   g.occurred_at AS consent_timestamp, w.occurred_at AS withdrawn_at,
                   n.source_org AS custodian_cbo, COALESCE(w.source, g.source) AS source,
                   CASE WHEN w.id IS NULL THEN g.signature ELSE w.signature END AS signature
            FROM """ + _CONSENT_IDS + """
            LEFT JOIN narratives n ON n.id = i.id
            """ + _consent_events("i.id") + """
            ORDER BY COALESCE(w.occurred_at, g.occurred_at) DESC NULLS LAST, i.id
            LIMIT %(limit)s OFFSET %(offset)s
            """,
            {"org_id": user.org_id, "limit": limit, "offset": offset},
        ).fetchall()
    for r in rows:
        for name in ("consent_timestamp", "withdrawn_at"):
            r[name] = r[name].isoformat() if r[name] else None
    return total, rows


def check_consent_log() -> Dict[str, Any]:
    with transaction() as conn:
        return consent_log.check(conn)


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

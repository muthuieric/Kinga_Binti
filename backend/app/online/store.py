"""Keeps what was found, for a limited time and apart from the stories."""

import hashlib
from collections import Counter
from typing import Any, Dict, List, Optional

from psycopg.types.json import Jsonb

from ..database import User, audit, transaction
from ..nlp.classifier import classifier_engine
from ..security import may_see_unreviewed_guess
from .clean import clean, guess_language, usable
from .sources import Found

KEEP_DAYS = 30

_COLUMNS = """id::text, source, kind, found_in, url, text, language, published_on, collected_at,
    expires_at, guess, markers, label, stance"""


def _delete_expired(conn) -> None:
    conn.execute("DELETE FROM online_items WHERE expires_at < now()")


def save(found: List[Found], source: str, user: User) -> Dict[str, int]:
    """Stores what is new and on the topic. Says how much was left out, and why."""
    result: Counter = Counter(found=len(found))
    rows = []
    seen = set()
    for item in found:
        text = clean(item.text)
        reason = usable(text)
        if not reason and text.casefold() in seen:
            reason = "known"
        seen.add(text.casefold())
        if not reason:
            language = guess_language(text)
            analysis = classifier_engine.analyze_text(text, language)
            topical = analysis["prediction_label"] in ("FGM", "Child marriage")
            # Most comments under a video are about something else. Nobody needs those.
            if not topical and not item.searched:
                reason = "off_topic"
        if reason:
            result[reason] += 1
            continue
        markers = sorted({m["matched_text"].lower() for m in analysis["detected_markers"]})
        rows.append((
            user.org_id, item.source, item.kind, hashlib.sha256(item.address.encode()).hexdigest(),
            clean(item.found_in)[:200] or item.source, item.url, text, language, item.published_on,
            KEEP_DAYS, analysis["prediction_label"], Jsonb(markers),
        ))
    with transaction() as conn:
        _delete_expired(conn)
        for row in rows:
            new = conn.execute(
                """
                INSERT INTO online_items (org_id, source, kind, fingerprint, found_in, url, text,
                    language, published_on, expires_at, guess, markers)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, now() + make_interval(days => %s), %s, %s)
                ON CONFLICT (org_id, fingerprint) DO NOTHING RETURNING 1
                """, row,
            ).fetchone()
            result["saved" if new else "known"] += 1
        audit(conn, "online.collect", user, "online_items", details={"source": source, **result})
    return {k: result[k] for k in
            ("found", "saved", "known", "off_topic", "too_short", "maybe_child")}


def _shown(row: Dict[str, Any], user: User) -> Dict[str, Any]:
    """Reviewers decide first, as with stories, and then see the guess."""
    if row["label"] is None and not may_see_unreviewed_guess(user.role):
        row.update(guess=None, markers=None)
    return row


def get_items(user: User, reviewed: Optional[bool], limit: int, offset: int) -> List[Dict[str, Any]]:
    with transaction() as conn:
        _delete_expired(conn)
        rows = conn.execute(
            f"""
            SELECT {_COLUMNS} FROM online_items
            WHERE org_id = %(org)s
              AND (%(reviewed)s::boolean IS NULL OR (label IS NOT NULL) = %(reviewed)s)
            ORDER BY published_on DESC NULLS LAST, id LIMIT %(limit)s OFFSET %(offset)s
            """,
            {"org": user.org_id, "reviewed": reviewed, "limit": limit, "offset": offset},
        ).fetchall()
    return [_shown(row, user) for row in rows]


def review(item_id: str, label: str, stance: str, user: User) -> Optional[Dict[str, Any]]:
    with transaction() as conn:
        row = conn.execute(
            f"""
            UPDATE online_items SET label = %s, stance = %s, reviewed_by = %s, reviewed_at = now()
            WHERE id = %s AND org_id = %s AND expires_at >= now() RETURNING {_COLUMNS}
            """, (label, stance, user.id, item_id, user.org_id),
        ).fetchone()
        if row:
            audit(conn, "online.review", user, "online_item", item_id)
    return row


def remove(user: User, item_id: Optional[str] = None) -> int:
    """One item, or all of the organization."""
    with transaction() as conn:
        count = conn.execute(
            "DELETE FROM online_items WHERE org_id = %s AND (%s::uuid IS NULL OR id = %s::uuid)",
            (user.org_id, item_id, item_id),
        ).rowcount
        audit(conn, "online.remove", user, "online_items", item_id, details={"removed": count})
    return count


def summary(user: User) -> Dict[str, Any]:
    """Counts of what is stored now. Topics and opinions only as people answered."""
    with transaction() as conn:
        _delete_expired(conn)
        rows = conn.execute(
            "SELECT source, label, stance FROM online_items WHERE org_id = %s", (user.org_id,)
        ).fetchall()
    done = [r for r in rows if r["label"]]
    return {
        "total": len(rows),
        "reviewed": len(done),
        "by_source": dict(Counter(r["source"] for r in rows)),
        "by_label": dict(Counter(r["label"] for r in done)),
        "by_stance": dict(Counter(r["stance"] for r in done)),
    }

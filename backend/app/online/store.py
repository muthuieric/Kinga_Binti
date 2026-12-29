"""Keeps what was found, for a limited time and apart from the stories."""

import hashlib
from collections import Counter
from datetime import date, timedelta
from typing import Any, Dict, List, Optional

from psycopg.types.json import Jsonb

from ..database import User, audit, transaction
from ..nlp.classifier import classifier_engine
from ..security import may_see_unreviewed_guess
from .clean import clean, guess_language, usable
from .sources import MAX_AGE_DAYS, Found
from .topics import LABEL, counties_in, topics_in, words_in

KEEP_DAYS = 30
RESULT = ("found", "saved", "known", "off_topic", "too_short", "maybe_child", "too_old")

_COLUMNS = """id::text, source, kind, found_in, url, text, language, counties, published_on,
    collected_at, expires_at, guess, markers, label, stance"""


def delete_expired(conn) -> None:
    conn.execute("DELETE FROM online_items WHERE expires_at < now()")
    conn.execute("DELETE FROM online_seen WHERE forget_at < now()")


def _describe(item: Found, topic: str, text: str, language: str) -> Optional[Dict[str, Any]]:
    """Its topics and the app's guess, or None if it is about something else."""
    analysis = classifier_engine.analyze_text(text, language)
    label = analysis["prediction_label"]
    by_keywords = [t for t, name in LABEL.items() if name == label]
    topics = topics_in(text)
    # The keyword list was made for stories. In the news, words such as "ceremony" mean little.
    if not topics and item.kind != "article":
        topics = by_keywords
    if not topics and not item.searched:
        return None
    if topics and label not in [LABEL[t] for t in topics]:
        label = LABEL[topics[0]]
    markers = {m["matched_text"].lower() for m in analysis["detected_markers"]}
    return {"topics": topics or [topic], "guess": label, "markers": sorted(markers | set(words_in(text)))}


def save(
    found: List[Found], source: str, topic: str, org_id: str,
    user: Optional[User] = None, problems: Optional[List[str]] = None,
) -> Dict[str, int]:
    """
    Stores what is new and on a topic. Says how much was left out, and why. Without a user, it was
    an automatic search.
    """
    result: Counter = Counter(found=len(found))
    rows = []
    seen = set()
    for item in found:
        text = clean(item.text)
        reason = usable(text)
        article = item.kind == "article"
        if not reason and text.casefold() in seen:
            reason = "known"
        seen.add(text.casefold())
        # Older ones would come back after they were deleted.
        if not reason and not article and item.published_on and (
            item.published_on < date.today() - timedelta(days=KEEP_DAYS)
        ):
            reason = "too_old"
        about = None
        if not reason:
            language = guess_language(text)
            about = _describe(item, topic, text, language)
            # Most comments under a video are about something else. Nobody needs those.
            reason = None if about else "off_topic"
        if reason or not about:
            result[reason] += 1
            continue
        rows.append({
            "org": org_id, "source": item.source, "kind": item.kind,
            "fingerprint": hashlib.sha256(item.address.encode()).hexdigest(),
            "found_in": clean(item.found_in)[:200] or item.source, "url": item.url, "text": text,
            "language": language, "counties": counties_in(text) if article else [],
            "published_on": item.published_on, "keep": KEEP_DAYS, "topics": about["topics"],
            # As long as a search can find it again.
            "remember": (MAX_AGE_DAYS if article else KEEP_DAYS) + 2,
            "guess": about["guess"], "markers": Jsonb(about["markers"]),
        })
    with transaction() as conn:
        delete_expired(conn)
        for row in rows:
            new = conn.execute(
                """
                INSERT INTO online_seen (org_id, fingerprint, kind, topics, published_on, forget_at)
                VALUES (%(org)s, %(fingerprint)s, %(kind)s, %(topics)s, %(published_on)s,
                        now() + make_interval(days => %(remember)s))
                ON CONFLICT DO NOTHING RETURNING 1
                """, row,
            ).fetchone()
            result["saved" if new else "known"] += 1
            if new:
                conn.execute(
                    """
                    INSERT INTO online_items (org_id, source, kind, fingerprint, found_in, url, text,
                        language, counties, published_on, expires_at, guess, markers)
                    VALUES (%(org)s, %(source)s, %(kind)s, %(fingerprint)s, %(found_in)s, %(url)s,
                        %(text)s, %(language)s, %(counties)s, %(published_on)s,
                        now() + make_interval(days => %(keep)s), %(guess)s, %(markers)s)
                    ON CONFLICT DO NOTHING
                    """, row,
                )
        counts = {k: result[k] for k in RESULT}
        _set_status(conn, org_id, source, topic, counts["saved"], problems or [])
        audit(conn, "online.collect", user, "online_items", org_id=org_id,
              details={"source": source, "topic": topic, "automatic": user is None, **counts})
    return counts


def _set_status(conn, org_id: str, source: str, topic: str, saved: int, problems: List[str]) -> None:
    conn.execute(
        """
        INSERT INTO online_status (org_id, source, topic, saved, problems) VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (org_id, source, topic) DO UPDATE
        SET searched_at = now(), saved = excluded.saved, problems = excluded.problems
        """, (org_id, source, topic, saved, Jsonb(problems)),
    )


def failed(org_id: str, source: str, topic: str, problem: str) -> None:
    with transaction() as conn:
        _set_status(conn, org_id, source, topic, 0, [problem])


def _shown(row: Dict[str, Any], user: User) -> Dict[str, Any]:
    """Reviewers decide first, as with stories, and then see the guess."""
    if row["label"] is None and not may_see_unreviewed_guess(user.role):
        row.update(guess=None, markers=None)
    return row


def get_items(
    user: User, reviewed: Optional[bool], source: Optional[str], county: Optional[str],
    limit: int, offset: int,
) -> List[Dict[str, Any]]:
    with transaction() as conn:
        delete_expired(conn)
        rows = conn.execute(
            f"""
            SELECT {_COLUMNS} FROM online_items
            WHERE org_id = %(org)s
              AND (%(reviewed)s::boolean IS NULL OR (label IS NOT NULL) = %(reviewed)s)
              AND (%(source)s::text IS NULL OR source = %(source)s)
              AND (%(county)s::text IS NULL OR %(county)s = ANY (counties))
            ORDER BY published_on DESC NULLS LAST, id LIMIT %(limit)s OFFSET %(offset)s
            """,
            {"org": user.org_id, "reviewed": reviewed, "source": source, "county": county,
             "limit": limit, "offset": offset},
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
    """One item, which a later search leaves out, or everything of the organization."""
    with transaction() as conn:
        count = conn.execute(
            "DELETE FROM online_items WHERE org_id = %s AND (%s::uuid IS NULL OR id = %s::uuid)",
            (user.org_id, item_id, item_id),
        ).rowcount
        if item_id is None:
            conn.execute("DELETE FROM online_seen WHERE org_id = %s", (user.org_id,))
            conn.execute("DELETE FROM online_status WHERE org_id = %s", (user.org_id,))
        audit(conn, "online.remove", user, "online_items", item_id, details={"removed": count})
    return count


def set_schedule(user: User, every_hours: Optional[int]) -> None:
    with transaction() as conn:
        if every_hours is None:
            conn.execute("DELETE FROM online_schedule WHERE org_id = %s", (user.org_id,))
        else:
            conn.execute(
                """
                INSERT INTO online_schedule (org_id, every_hours) VALUES (%s, %s)
                ON CONFLICT (org_id) DO UPDATE SET every_hours = excluded.every_hours,
                    next_run_at = least(online_schedule.next_run_at,
                                        now() + make_interval(hours => excluded.every_hours))
                """, (user.org_id, every_hours),
            )
        audit(conn, "online.schedule", user, "online_items", details={"every_hours": every_hours})


def claim_due() -> Optional[str]:
    """An organization whose automatic search is due, for one worker only."""
    with transaction() as conn:
        row = conn.execute(
            """
            UPDATE online_schedule SET next_run_at = now() + make_interval(hours => every_hours)
            WHERE org_id = (SELECT org_id FROM online_schedule WHERE next_run_at <= now()
                            ORDER BY next_run_at LIMIT 1 FOR UPDATE SKIP LOCKED)
            RETURNING org_id::text
            """
        ).fetchone()
    return row["org_id"] if row else None


def summary(user: User) -> Dict[str, Any]:
    """Counts of what is stored now, and of the news of the last year."""
    with transaction() as conn:
        delete_expired(conn)
        rows = conn.execute(
            "SELECT source, counties, label, stance FROM online_items WHERE org_id = %s", (user.org_id,)
        ).fetchall()
        # The topics come from the app, so reviewers do not see them.
        months = conn.execute(
            """
            SELECT to_char(published_on, 'YYYY-MM') AS month, topic, count(*) AS n
            FROM online_seen, unnest(topics) AS topic
            WHERE org_id = %s AND kind = 'article'
              AND published_on >= date_trunc('month', now()) - interval '11 months'
            GROUP BY 1, 2 ORDER BY 1
            """, (user.org_id,),
        ).fetchall() if may_see_unreviewed_guess(user.role) else []
        status = conn.execute(
            "SELECT source, searched_at, problems FROM online_status WHERE org_id = %s", (user.org_id,)
        ).fetchall()
        schedule = conn.execute(
            "SELECT every_hours, next_run_at FROM online_schedule WHERE org_id = %s", (user.org_id,)
        ).fetchone()
    done = [r for r in rows if r["label"]]
    by_month: Dict[str, Dict[str, int]] = {}
    for m in months:
        by_month.setdefault(m["month"], {})[m["topic"]] = m["n"]
    last: Dict[str, Dict[str, Any]] = {}
    for s in status:
        entry = last.setdefault(s["source"], {"searched_at": s["searched_at"], "problems": []})
        entry["searched_at"] = max(entry["searched_at"], s["searched_at"])
        entry["problems"] += [p for p in s["problems"] if p not in entry["problems"]]
    return {
        "total": len(rows),
        "reviewed": len(done),
        "by_source": dict(Counter(r["source"] for r in rows)),
        "by_county": dict(Counter(c for r in rows for c in r["counties"])),
        "by_label": dict(Counter(r["label"] for r in done)),
        "by_stance": dict(Counter(r["stance"] for r in done)),
        "by_month": [{"month": month, "topics": topics} for month, topics in by_month.items()],
        "last": last,
        "every_hours": schedule["every_hours"] if schedule else None,
        "next_run_at": schedule["next_run_at"] if schedule else None,
    }

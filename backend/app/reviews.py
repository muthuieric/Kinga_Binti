"""Storage of reviews: one current review per narrative (see migration 0006)."""

from typing import Any, Dict, List, Optional, Tuple

from psycopg.types.json import Jsonb

from .database import (
    _LABEL, SHOWN, SYNTHETIC, Filters, User, _lock_narrative, _matching, audit, transaction,
)
from .schemas import NOT_SURE, ReviewSubmission


class ReviewChanged(RuntimeError):
    """The review is no longer the one that the user saw."""


class OwnStory(RuntimeError):
    """The user recorded the narrative, so somebody else has to review it."""


# Nobody recorded the generated samples, whoever had them made.
_OWN = "(n.created_by_user_id IS NOT DISTINCT FROM %(id)s AND NOT n.is_synthetic)"


def get_queue(
    user: User, state: str, include_synthetic: bool, limit: int, offset: int
) -> Tuple[int, int, List[Dict[str, Any]]]:
    """
    The number of narratives in that state that the user may review, the number that the user
    recorded and may not review, and one page of the first ones, oldest first.
    """
    origins = SHOWN + SYNTHETIC if include_synthetic else SHOWN
    matching, params = _matching(user, origins, Filters(review_status=state))
    matching += " AND n.org_id = %(org_id)s"  # samples without an organization cannot be reviewed
    with transaction() as conn:
        counts = conn.execute(
            f"SELECT count(*) FILTER (WHERE NOT {_OWN}) AS total, count(*) FILTER (WHERE {_OWN}) AS own"
            + matching, params,
        ).fetchone()
        rows = conn.execute(
            """
            SELECT n.id::text AS narrative_id, c.body AS narrative, c.language, n.sub_county,
                   n.is_synthetic, n.collected_at, v.notes, COALESCE(v.version, 0) AS version
            """ + matching + f" AND NOT {_OWN} ORDER BY n.collected_at, n.id LIMIT %(limit)s OFFSET %(offset)s",
            {**params, "limit": limit, "offset": offset},
        ).fetchall()
        audit(conn, "review_queue_read", user, "narrative", details={"count": len(rows)})
    for r in rows:
        r["date_collected"] = r.pop("collected_at").isoformat()
    return counts["total"], counts["own"], rows


def _status(label: str, stance: str, guess: str) -> str:
    if label == NOT_SURE or stance == "needs_review":
        return "flagged"
    return "verified" if label == guess else "corrected"


def save_review(narrative_id: str, review: ReviewSubmission, user: User) -> Optional[Dict[str, Any]]:
    """
    Returns the saved review with the stored analysis, or None if the user's organization has no
    such narrative. Raises ReviewChanged if the user reviewed an outdated version, and OwnStory if
    the user recorded the narrative.
    """
    with transaction() as conn:
        # Waits for a withdrawal or another review of the same narrative.
        _lock_narrative(conn, narrative_id)
        stored = conn.execute(
            """
            SELECT c.prediction_label, c.prediction_score, c.stance, """ + _LABEL + """ AS label,
                   """ + _OWN + """ AS own
            FROM narratives n JOIN narrative_contents c ON c.narrative_id = n.id
            WHERE n.id = %(narrative_id)s AND n.org_id = %(org_id)s
            """,
            {"narrative_id": narrative_id, "org_id": user.org_id, "id": user.id},
        ).fetchone()
        if not stored:
            return None
        if stored["own"]:
            raise OwnStory
        guess = {
            "label": stored["prediction_label"],
            "score": float(stored["prediction_score"]),
            "stance": stored["stance"],
        }
        row = {
            "label": review.label,
            "stance": review.stance,
            "notes": review.notes or None,
            "status": _status(review.label, review.stance, guess["label"]),
        }
        current = conn.execute(
            """
            SELECT label, stance, notes, status, version, reviewer_user_id::text AS reviewer
            FROM narrative_reviews WHERE narrative_id = %s
            """,
            (narrative_id,),
        ).fetchone()
        version = current["version"] if current else 0
        # The same review again, because its answer got lost on the way.
        repeated = (
            version == review.version + 1
            and current["reviewer"] == user.id
            and all(current[key] == value for key, value in row.items())
        )
        if version != review.version and not repeated:
            raise ReviewChanged
        if not repeated:
            version += 1
            conn.execute(
                """
                INSERT INTO narrative_reviews
                    (narrative_id, reviewer_user_id, label, stance, notes, status, model_guess_snapshot)
                VALUES (%(narrative_id)s, %(user_id)s, %(label)s, %(stance)s, %(notes)s, %(status)s,
                        %(guess)s)
                ON CONFLICT (narrative_id) DO UPDATE SET
                    reviewer_user_id = EXCLUDED.reviewer_user_id, label = EXCLUDED.label,
                    stance = EXCLUDED.stance, notes = EXCLUDED.notes, status = EXCLUDED.status,
                    model_guess_snapshot = EXCLUDED.model_guess_snapshot,
                    version = narrative_reviews.version + 1, updated_at = now()
                """,
                {**row, "narrative_id": narrative_id, "user_id": user.id, "guess": Jsonb(guess)},
            )
            audit(
                conn, "review_changed" if current else "review_created", user, "narrative",
                narrative_id, details={"status": row["status"], "version": version},
            )
    return {
        **row,
        "narrative_id": narrative_id,
        "version": version,
        "model_guess_snapshot": guess,
        "recorded_label": stored["label"],
        "agrees": None if review.label == NOT_SURE else review.label == guess["label"],
    }

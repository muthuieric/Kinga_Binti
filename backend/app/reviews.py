"""Storage of reviews: one current review per narrative (see migration 0006), and what the first two
reviewers answered independently (see migration 0007)."""

from typing import Any, Dict, List, Optional, Tuple

from psycopg.types.json import Jsonb

from .database import (
    _LABEL, SHOWN, SYNTHETIC, Filters, User, _lock_narrative, _matching, audit, transaction,
)
from .schemas import NOT_SURE, REVIEW_NOTES_MAX_CHARS, ReviewSubmission

UNCLEAR = "needs_review"


class ReviewChanged(RuntimeError):
    """The review is no longer the one that the user saw."""


class OwnStory(RuntimeError):
    """The user recorded the narrative, so somebody else has to review it."""


class OwnDispute(RuntimeError):
    """The user gave one of two different answers, so somebody else has to decide."""


# Nobody recorded the generated samples, whoever had them made.
_OWN = "(n.created_by_user_id IS NOT DISTINCT FROM %(id)s AND NOT n.is_synthetic)"


# Two reviewers answered differently, and this user is one of them.
_OWN_DISPUTE = """
    (v.status = 'flagged' AND a.mine AND EXISTS (
        SELECT 1 FROM review_answers f JOIN review_answers s USING (narrative_id)
        WHERE f.narrative_id = n.id AND f.position = 1 AND s.position = 2
          AND (f.label, f.stance) <> (s.label, s.stance)))
"""


def get_queue(
    user: User, state: str, include_synthetic: bool, limit: int, offset: int
) -> Tuple[int, int, List[Dict[str, Any]]]:
    """
    The number of narratives in that state that the user may review, the number that only somebody
    else may review because the user recorded them, and one page of the first ones: those without
    any answer first, then oldest first.
    """
    origins = SHOWN + SYNTHETIC if include_synthetic else SHOWN
    matching, params = _matching(user, origins, Filters(review_status=state))
    # Samples without an organization cannot be reviewed.
    matching += f" AND n.org_id = %(org_id)s AND NOT {_OWN_DISPUTE}"
    with transaction() as conn:
        counts = conn.execute(
            f"SELECT count(*) FILTER (WHERE NOT {_OWN}) AS total, count(*) FILTER (WHERE {_OWN}) AS own"
            + matching, params,
        ).fetchone()
        rows = conn.execute(
            """
            SELECT n.id::text AS narrative_id, c.body AS narrative, c.language, n.sub_county,
                   n.is_synthetic, n.collected_at, v.notes, COALESCE(v.version, 0) AS version
            """ + matching + f""" AND NOT {_OWN}
            ORDER BY v.id IS NOT NULL, n.collected_at, n.id LIMIT %(limit)s OFFSET %(offset)s
            """,
            {**params, "limit": limit, "offset": offset},
        ).fetchall()
        audit(conn, "review_queue_read", user, "narrative", details={"count": len(rows)})
    for r in rows:
        r["date_collected"] = r.pop("collected_at").isoformat()
        if state == "waiting":  # may have a first answer, which nobody should notice
            r["notes"], r["version"] = None, 0
    return counts["total"], counts["own"], rows


def _status(label: str, stance: str, guess: str) -> str:
    if label == NOT_SURE or stance == UNCLEAR:
        return "flagged"
    return "verified" if label == guess else "corrected"


def _combine(first: Dict[str, Any], second: Dict[str, Any], guess: str) -> Dict[str, Any]:
    """What counts after two answers. Where they differ it is open, until somebody else decides."""
    label = first["label"] if first["label"] == second["label"] else NOT_SURE
    stance = first["stance"] if first["stance"] == second["stance"] else UNCLEAR
    notes = " / ".join(r["notes"] for r in (first, second) if r["notes"])
    return {
        "label": label, "stance": stance, "status": _status(label, stance, guess),
        "notes": notes[:REVIEW_NOTES_MAX_CHARS].strip() or None,
    }


def save_review(narrative_id: str, review: ReviewSubmission, user: User) -> Optional[Dict[str, Any]]:
    """
    Returns the saved answer with the stored analysis, or None if the user's organization has no
    such narrative. `status` and `version` are those of the review that counts. The second reviewer
    answers as if nobody had before, with version 0.

    Raises ReviewChanged if the user reviewed an outdated version, OwnStory if the user recorded the
    narrative, and OwnDispute if the user gave one of two different answers.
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
        given = {"label": review.label, "stance": review.stance, "notes": review.notes or None}
        row = {**given, "status": _status(review.label, review.stance, guess["label"])}
        current = conn.execute(
            """
            SELECT label, stance, notes, status, version, reviewer_user_id::text AS reviewer
            FROM narrative_reviews WHERE narrative_id = %s
            """,
            (narrative_id,),
        ).fetchone()
        answers = conn.execute(
            """
            SELECT label, stance, reviewer_user_id::text AS reviewer
            FROM review_answers WHERE narrative_id = %s ORDER BY position
            """,
            (narrative_id,),
        ).fetchall()
        version = current["version"] if current else 0
        mine = next((a for a in answers if a["reviewer"] == user.id), None)
        same_as_mine = mine and all(mine[key] == given[key] for key in ("label", "stance"))
        is_second = user.role == "reviewer" and len(answers) == 1 and not mine

        def write(reviewer: str, action: str) -> None:
            nonlocal version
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
                {**row, "narrative_id": narrative_id, "user_id": reviewer, "guess": Jsonb(guess)},
            )
            audit(
                conn, action, user, "narrative", narrative_id,
                details={"status": row["status"], "version": version},
            )

        def keep_answer(position: int) -> None:
            conn.execute(
                """
                INSERT INTO review_answers (narrative_id, position, reviewer_user_id, label, stance)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (narrative_id, position, user.id, review.label, review.stance),
            )

        if is_second:
            if review.version != 0:
                raise ReviewChanged
            keep_answer(2)
            if current["reviewer"] == answers[0]["reviewer"]:
                row = _combine(current, given, guess["label"])
                write(current["reviewer"], "review_second")
            else:  # somebody else has decided since; the answer only counts for the agreement
                row = current
                audit(
                    conn, "review_second", user, "narrative", narrative_id,
                    details={"status": row["status"], "version": version},
                )
        elif len(answers) == 2 and mine is answers[1] and review.version == 0 and same_as_mine:
            row = current  # the second answer again, because the reply got lost on the way
        else:
            # The same review again, because its answer got lost on the way.
            repeated = (
                version == review.version + 1
                and current["reviewer"] == user.id
                and all(current[key] == value for key, value in row.items())
            )
            if version != review.version and not repeated:
                raise ReviewChanged
            if not repeated:
                if len(answers) == 2 and mine and current["status"] == "flagged" and any(
                    answers[0][key] != answers[1][key] for key in ("label", "stance")
                ):
                    raise OwnDispute
                write(user.id, "review_changed" if current else "review_created")
                if not current and user.role == "reviewer":
                    keep_answer(1)
        answered_second = is_second or (len(answers) == 2 and mine is answers[1])
    return {
        **given,
        "narrative_id": narrative_id,
        "status": row["status"],
        "version": version,
        "model_guess_snapshot": guess,
        "recorded_label": stored["label"],
        "colleague_agrees": (
            all(answers[0][key] == given[key] for key in ("label", "stance"))
            if answered_second else None
        ),
        "agrees": None if review.label == NOT_SURE else review.label == guess["label"],
    }

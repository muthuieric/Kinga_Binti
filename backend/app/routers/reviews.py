"""Reviewers read a narrative and decide for themselves, before they see what the keywords suggest."""

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from .. import reviews
from ..schemas import QueueItem, ReviewQueue, ReviewResult, ReviewSubmission
from ..security import CurrentUser

router = APIRouter(prefix="/reviews", tags=["Reviews"])


@router.get("/queue", response_model=ReviewQueue)
def review_queue(
    user: CurrentUser,
    state: Literal["waiting", "flagged"] = Query("waiting", description="Flagged: for a second look"),
    include_synthetic: bool = Query(False, description="Also return generated samples and test records"),
    limit: int = Query(10, ge=1, le=50),
    offset: int = Query(0, ge=0, le=1_000_000),
):
    """
    Narratives of the user's organization that need a review, oldest first. Those that the user
    recorded are only counted, in `own`: somebody else has to review them.

    Two users with the role reviewer answer every narrative. The second one is not told that there
    is an answer already. Where they differ, the narrative is flagged for somebody else to decide.
    """
    total, own, items = reviews.get_queue(user, state, include_synthetic, limit, offset)
    return ReviewQueue(total=total, own=own, items=[QueueItem(**item) for item in items])


@router.post("/{narrative_id}", response_model=ReviewResult)
def submit_review(narrative_id: UUID, review: ReviewSubmission, user: CurrentUser):
    """
    Saves a review and answers with what the keywords had suggested. `version` is the one that the
    reviewer saw: if somebody else has saved a review since, this is refused with 409. Nobody
    may review a narrative that they recorded (403).
    """
    try:
        saved = reviews.save_review(str(narrative_id), review, user)
    except reviews.OwnStory:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "You recorded this story yourself, so someone else has to review it.",
        )
    except reviews.OwnDispute:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "You and a colleague answered differently, so someone else has to decide.",
        )
    except reviews.ReviewChanged:
        raise HTTPException(status.HTTP_409_CONFLICT, "Someone else has already reviewed this story.")
    if not saved:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This story no longer exists.")
    return saved

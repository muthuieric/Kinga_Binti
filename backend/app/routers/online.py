"""TRIAL: public posts and news, kept apart from the stories. Who may call what: see security.py."""

from datetime import date, datetime
from typing import Dict, List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from ..config import settings
from ..online import sources, store
from ..schemas import Label, Stance
from ..security import CurrentUser

router = APIRouter(prefix="/online", tags=["Online sources (trial)"])

Source = Literal["sample", "news", "gdelt", "youtube"]


class SourceStatus(BaseModel):
    source: Source
    ready: bool


class OnlineSummary(BaseModel):
    keep_days: int
    live: bool
    sources: List[SourceStatus]
    total: int
    reviewed: int
    by_source: Dict[str, int]
    by_label: Dict[str, int]
    by_stance: Dict[str, int]


class Search(BaseModel):
    source: Source
    topic: Literal["fgm", "child_marriage"]


class Collected(BaseModel):
    found: int
    saved: int
    known: int
    off_topic: int
    too_short: int
    maybe_child: int
    problems: List[str]


class OnlineItem(BaseModel):
    id: UUID
    source: Source
    kind: Literal["article", "comment"]
    found_in: str
    url: Optional[str]
    text: str
    language: str
    published_on: Optional[date]
    collected_at: datetime
    expires_at: datetime
    guess: Optional[str]
    markers: Optional[List[str]]
    label: Optional[str]
    stance: Optional[str]


class OnlineReview(BaseModel):
    label: Label
    stance: Stance


@router.get("/summary", response_model=OnlineSummary)
def get_summary(user: CurrentUser):
    live = settings.ONLINE_LIVE
    ready = {"sample": True, "news": live, "gdelt": live,
             "youtube": live and bool(settings.YOUTUBE_API_KEY)}
    return {
        **store.summary(user), "live": live, "keep_days": store.KEEP_DAYS,
        "sources": [{"source": s, "ready": r} for s, r in ready.items()],
    }


@router.get("", response_model=List[OnlineItem])
def get_items(
    user: CurrentUser,
    reviewed: Optional[bool] = None,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0, le=1_000_000),
):
    return store.get_items(user, reviewed, limit, offset)


@router.post("/collect", response_model=Collected)
def collect(search: Search, user: CurrentUser):
    """Asks one source once. Nothing is collected on its own."""
    try:
        found, problems = sources.collect(search.source, search.topic)
    except sources.SourceError as exc:
        raise HTTPException(502, str(exc))
    return {**store.save(found, search.source, user), "problems": problems}


@router.post("/remove-all")
def remove_all(user: CurrentUser) -> Dict[str, int]:
    return {"removed": store.remove(user)}


@router.post("/{item_id}/review", response_model=OnlineItem)
def review(item_id: UUID, answer: OnlineReview, user: CurrentUser):
    saved = store.review(str(item_id), answer.label, answer.stance, user)
    if not saved:
        raise HTTPException(404, "This item is no longer stored.")
    return saved


@router.post("/{item_id}/remove")
def remove(item_id: UUID, user: CurrentUser) -> Dict[str, int]:
    return {"removed": store.remove(user, str(item_id))}

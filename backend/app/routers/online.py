"""Public posts and news, kept apart from the stories. Who may call what: see security.py."""

from datetime import date, datetime
from typing import Annotated, Any, Dict, List, Literal, Optional, get_args
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import AfterValidator, BaseModel, StringConstraints

from ..config import settings
from ..online import sources, store
from ..online.clean import MAX_CHARS, clean
from ..online.topics import SEARCH
from ..schemas import Stance, no_null_characters
from ..security import CurrentUser

router = APIRouter(prefix="/online", tags=["Online sources"])

SearchSource = Literal["sample", "news", "gdelt", "youtube", "bluesky", "mastodon"]
Source = Literal[SearchSource, "manual"]
Topic = Literal["fgm", "child_marriage", "gbv"]
assert set(get_args(Topic)) == set(SEARCH)
# As for stories, and GBV.
OnlineLabel = Literal["FGM", "Child marriage", "GBV", "Other", "None", "Not sure"]
# Where no program may read for free. Private groups are left out on purpose.
Platform = Literal["Facebook", "Instagram", "TikTok", "X", "Radio or TV", "Another website"]


class SourceStatus(BaseModel):
    source: SearchSource
    ready: bool
    searched_at: Optional[datetime] = None
    problems: List[str] = []


class Month(BaseModel):
    month: str
    topics: Dict[str, int]


class OnlineSummary(BaseModel):
    keep_days: int
    live: bool
    sources: List[SourceStatus]
    total: int
    reviewed: int
    by_source: Dict[str, int]
    by_county: Dict[str, int]
    by_label: Dict[str, int]
    by_stance: Dict[str, int]
    by_month: List[Month]
    every_hours: Optional[int]
    next_run_at: Optional[datetime]


class Search(BaseModel):
    source: SearchSource
    topic: Topic


class Schedule(BaseModel):
    every_hours: Optional[Literal[24, 168]]


class Typed(BaseModel):
    """What someone saw in public and typed in, without who wrote it."""

    platform: Platform
    topic: Topic
    text: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_CHARS),
        AfterValidator(no_null_characters),
    ]


class Collected(BaseModel):
    found: int
    saved: int
    known: int
    off_topic: int
    too_short: int
    maybe_child: int
    too_old: int
    problems: List[str]


class OnlineItem(BaseModel):
    id: UUID
    source: Source
    kind: Literal["article", "comment", "post"]
    found_in: str
    url: Optional[str]
    text: str
    language: str
    counties: List[str]
    published_on: Optional[date]
    collected_at: datetime
    expires_at: datetime
    guess: Optional[str]
    markers: Optional[List[str]]
    label: Optional[str]
    stance: Optional[str]


class OnlineReview(BaseModel):
    label: OnlineLabel
    stance: Stance


@router.get("/summary", response_model=OnlineSummary)
def get_summary(user: CurrentUser):
    counts = store.summary(user)
    last: Dict[str, Any] = counts.pop("last")
    return {
        **counts, "live": settings.ONLINE_LIVE, "keep_days": store.KEEP_DAYS,
        "sources": [
            {"source": s, "ready": sources.ready(s), **last.get(s, {})} for s in sources.SOURCES
        ],
    }


@router.get("", response_model=List[OnlineItem])
def get_items(
    user: CurrentUser,
    reviewed: Optional[bool] = None,
    source: Optional[Source] = None,
    county: Optional[str] = Query(None, max_length=40),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0, le=1_000_000),
):
    return store.get_items(user, reviewed, source, county, limit, offset)


@router.post("/collect", response_model=Collected)
def collect(search: Search, user: CurrentUser):
    """Asks one source once."""
    try:
        found, problems = sources.collect(search.source, search.topic)
    except sources.SourceError as exc:
        store.failed(user.org_id, search.source, search.topic, str(exc))
        raise HTTPException(502, str(exc))
    saved = store.save(found, search.source, search.topic, user.org_id, user, problems)
    return {**saved, "problems": problems}


@router.post("/add", response_model=Collected)
def add(typed: Typed, user: CurrentUser):
    """For platforms that no program may read for free. Goes through the same steps as the rest."""
    item = sources.Found(
        "manual", "post", f"manual:{clean(typed.text).casefold()}", typed.platform, None, typed.text,
        date.today(), searched=True,
    )
    return {**store.save([item], "manual", typed.topic, user.org_id, user), "problems": []}


@router.post("/schedule")
def set_schedule(schedule: Schedule, user: CurrentUser) -> Dict[str, Optional[int]]:
    """Automatic searches of all sources every day or week, or none. The worker does them."""
    if schedule.every_hours and not settings.ONLINE_LIVE:
        raise HTTPException(409, "Real sources are switched off.")
    store.set_schedule(user, schedule.every_hours)
    return {"every_hours": schedule.every_hours}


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

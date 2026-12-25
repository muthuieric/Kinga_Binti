from fastapi import APIRouter
from collections import Counter
from ..database import SHOWN, SYNTHETIC, get_records
from ..security import CurrentUser, guess_is_visible, may_see_analysis
from ..schemas import StatsResponse
from ..signals import signals_by_sub_county

router = APIRouter(prefix="/stats", tags=["Statistics"])

@router.get("", response_model=StatsResponse)
def get_statistics(user: CurrentUser, include_synthetic: bool = False):
    """
    Returns aggregated research statistics across narratives and demographic metadata.
    Categories and stances come from the analysis, signals from reviews; field workers get neither.
    For reviewers, categories and stances count only the narratives with a review.
    """
    records = get_records(user, SHOWN + SYNTHETIC if include_synthetic else SHOWN)
    total = len(records)

    if total == 0:
        return StatsResponse(
            total_narratives=0,
            by_language={},
            by_category={},
            by_sub_county={},
            by_stance={},
            signals_by_sub_county={},
            by_review={},
            by_consent={},
        )

    languages = Counter([r.get("language") or "Unknown" for r in records])
    guessed = [r for r in records if guess_is_visible(user.role, r["review_status"])]
    categories = Counter([r.get("prediction_label") or "Unclassified" for r in guessed])
    sub_counties = Counter([r.get("sub_county") or "Unknown" for r in records])
    stances = Counter([r.get("discourse_stance") or "Unknown" for r in guessed])
    shows_analysis = may_see_analysis(user.role)

    return StatsResponse(
        total_narratives=total,
        by_language=dict(languages),
        by_category=dict(categories),
        by_sub_county=dict(sub_counties),
        by_stance=dict(stances),
        signals_by_sub_county=(
            signals_by_sub_county(records) if shows_analysis else {}
        ),
        by_review=dict(Counter(r["review_status"] for r in records)) if shows_analysis else {},
        by_consent=dict(Counter(r["consent_status"] for r in records)),
    )


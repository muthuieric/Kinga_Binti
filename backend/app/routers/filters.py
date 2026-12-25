"""The filters of the Stories page. The export takes the same ones, so that both show the same."""

from datetime import date
from typing import Annotated, Optional

from fastapi import Depends, Query
from pydantic import AfterValidator

from ..database import Filters
from ..schemas import Label, ReviewState, no_null_characters

NoNull = Annotated[str, AfterValidator(no_null_characters)]


def _filters(
    language: Optional[NoNull] = Query(None, description="Swahili, Maa or English"),
    sub_county: Optional[NoNull] = Query(None),
    category: Optional[NoNull] = Query(None, description="What the keywords suggest"),
    label: Optional[Label] = Query(None, description="What the reviewer chose, or else whoever recorded it"),
    review_status: Optional[ReviewState] = Query(None),
    date_from: Optional[date] = Query(None, description="First day, in Kenyan time"),
    date_to: Optional[date] = Query(None, description="Last day, in Kenyan time"),
    search: Optional[NoNull] = Query(None, max_length=200, description="Part of the narrative text or ID"),
) -> Filters:
    return Filters(
        language=language, sub_county=sub_county, category=category, label=label,
        review_status=review_status, date_from=date_from, date_to=date_to, search=search,
    )


RecordFilters = Annotated[Filters, Depends(_filters)]

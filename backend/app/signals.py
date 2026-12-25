"""Counts of what reviewers found per sub-county, for the map and the overview."""

from collections import defaultdict
from typing import Any, Dict, List

from .schemas import SubCountySignals

# With fewer reviewed narratives than this, a sub-county is not described at all.
MIN_REVIEWED = 5


def count_signals(records: List[Dict[str, Any]]) -> SubCountySignals:
    """Uses reviews only: what the keywords suggest is never counted as a finding."""
    harm = [r for r in records if r["review_stance"] == "harm_reported"]
    support = sum(r["review_stance"] == "supports_practice" for r in records)
    advocacy = sum(r["review_stance"] == "opposition_or_advocacy" for r in records)
    neutral = sum(r["review_stance"] == "neutral_or_context" for r in records)
    reviewed = len(harm) + support + advocacy + neutral
    return SubCountySignals(
        total=len(records),
        harm=len(harm),
        support=support,
        advocacy=advocacy,
        neutral=neutral,
        needs_review=len(records) - reviewed,
        reviewed=reviewed,
        harm_fgm=sum(r["review_label"] == "FGM" for r in harm),
        harm_child_marriage=sum(r["review_label"] == "Child marriage" for r in harm),
        enough=reviewed >= MIN_REVIEWED,
    )


def signals_by_sub_county(records: List[Dict[str, Any]]) -> Dict[str, SubCountySignals]:
    places = defaultdict(list)
    for record in records:
        places[record["sub_county"] or "Unknown"].append(record)
    return {place: count_signals(here) for place, here in places.items()}

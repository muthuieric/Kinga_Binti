import csv
import io
import json

from fastapi import APIRouter, Query, Response

from ..database import SHOWN, SYNTHETIC, Filters, count_records, get_records, log_action
from ..security import CurrentUser
from .filters import RecordFilters

router = APIRouter(prefix="/export", tags=["Export"])

COLUMNS = (
    "narrative_id", "date_collected", "sub_county", "language", "age_band", "gender", "source_org",
    "origin", "consent_status", "label", "prediction_label", "prediction_score",
    "discourse_stance", "review_status", "review_label", "review_stance",
)
# What the narrator said, or words from it
TEXT_COLUMNS = ("detected_markers", "narrative")


def _csv_text(value):
    """Stops spreadsheets from running a cell as a formula: a leading apostrophe makes it text."""
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def _origins(include_synthetic: bool):
    return SHOWN + SYNTHETIC if include_synthetic else SHOWN


def _scope(filters: Filters) -> dict:
    """The filters for the audit log. A search can quote a narrative, so only its use is logged."""
    scope = {name: str(value) for name, value in vars(filters).items() if value}
    if "search" in scope:
        scope["search"] = True
    return scope


@router.get("/count")
def count_export(user: CurrentUser, filters: RecordFilters, include_synthetic: bool = False):
    """How many narratives an export with these filters would contain."""
    return {"count": count_records(user, _origins(include_synthetic), filters)}


@router.get("")
def export_data(
    user: CurrentUser,
    filters: RecordFilters,
    format: str = Query("json", pattern="^(json|csv)$"),
    include_text: bool = Query(False, description="CSV only: add the full text. JSON always has it"),
    include_synthetic: bool = False,
):
    """
    Exports the narratives that match the filters. A CSV file has no narrative text unless it is
    asked for. The number of narratives is in the header X-Record-Count.
    """
    records = get_records(user, _origins(include_synthetic), filters)
    with_text = include_text or format == "json"
    log_action(user, "narratives_exported", "narrative", {
        "format": format, "count": len(records), "includes_text": with_text,
        "includes_synthetic": include_synthetic, "filters": _scope(filters),
    })

    if format == "csv":
        output = io.StringIO()
        writer = csv.DictWriter(output, COLUMNS + (TEXT_COLUMNS if with_text else ()), extrasaction="ignore")
        writer.writeheader()
        for r in records:
            markers = "; ".join(f"{m.get('term')} ({m.get('category')})" for m in r["detected_markers"])
            row = {**r, "detected_markers": markers}
            writer.writerow({key: _csv_text(value) for key, value in row.items()})
        content, media_type = output.getvalue(), "text/csv"
    else:
        content, media_type = json.dumps(records, indent=2, ensure_ascii=False), "application/json"
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f"attachment; filename=narratives.{format}",
            "X-Record-Count": str(len(records)),
        },
    )

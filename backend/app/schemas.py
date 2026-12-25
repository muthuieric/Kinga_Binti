from typing import Annotated, Any, Dict, List, Literal, Optional, get_args
from uuid import UUID

from pydantic import AfterValidator, AwareDatetime, BaseModel, BeforeValidator, Field, StringConstraints

# Accepted values and limits. The web and mobile forms use the same ones from
# frontend/src/shared/domain.ts; tests/test_validation.py fails if the two differ.
Language = Literal["English", "Swahili", "Maa"]
AgeBand = Literal["Under 18", "18–25", "26–35", "36–50", "50+"]
Gender = Literal["Female", "Male", "Other", "Prefer not to say"]
SubCounty = Literal[
    "Narok North",
    "Narok South",
    "Narok East",
    "Narok West",
    "Trans Mara West",
    "Trans Mara East",
    "Kajiado Central",
    "Kajiado North",
    "Kajiado South",
    "Kajiado East",
    "Kajiado West",
]
Label = Literal["FGM", "Child marriage", "Other", "None", "Not sure"]
NOT_SURE = "Not sure"  # no human label, so never compared with the analysis
AGE_BANDS = get_args(AgeBand)

NARRATIVE_MIN_CHARS = 10
NARRATIVE_MAX_CHARS = 10_000
SOURCE_ORG_MAX_CHARS = 100  # column width in PostgreSQL
BATCH_MAX_ITEMS = 500

def no_null_characters(value: str) -> str:
    if "\0" in value:
        raise ValueError("must not contain null characters")  # PostgreSQL cannot store them
    return value


SourceOrg = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=SOURCE_ORG_MAX_CHARS),
    AfterValidator(no_null_characters),
]


def _use_en_dash(value: Any) -> Any:
    """Accepts "18-25" typed with a plain hyphen, which is common in imported files."""
    return value.replace("-", "–") if isinstance(value, str) else value


class NarrativeSubmission(BaseModel):
    narrative: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=NARRATIVE_MIN_CHARS, max_length=NARRATIVE_MAX_CHARS),
        AfterValidator(no_null_characters),
    ] = Field(..., description="Community narrative text in English, Swahili or Maa")
    language: Language
    age_band: Annotated[AgeBand, BeforeValidator(_use_en_dash)]
    gender: Gender
    sub_county: SubCounty = Field(..., description="Narok or Kajiado sub-county")
    source_org: SourceOrg = Field(..., description="Community-based organisation (e.g., Tareto Africa Trust)")
    label: Label = Field(..., description="Ground truth annotation label")
    consent_given: bool = Field(..., description="Mandatory informed consent confirmation")

class NewNarrative(NarrativeSubmission):
    """One narrative from the web or mobile app, which may send it again after a lost connection."""

    narrative_id: Optional[UUID] = Field(
        None, description="Random ID chosen by the app. Sending it again never stores a second copy"
    )
    recorded_at: Optional[AwareDatetime] = Field(
        None, description="When it was recorded and consent was given, if it is sent later"
    )

class PredictionResult(BaseModel):
    prediction_label: str
    prediction_score: float
    confidence_breakdown: Dict[str, float]
    detected_markers: List[Dict[str, Any]]
    discourse_stance: str
    cultural_context_notes: str

class SubmitResponse(BaseModel):
    message: str
    narrative_id: str
    status: Literal["created", "existing"]
    analysis: Optional[PredictionResult]  # None for field workers

class NarrativeRecord(BaseModel):
    narrative_id: str
    age_band: str
    gender: str
    sub_county: str
    source_org: str
    consent_given: bool
    consent_status: str
    date_collected: str
    narrative: str
    language: str
    label: str
    # The analysis is None for field workers: see without_analysis() in routers/narratives.py.
    prediction_label: Optional[str]
    prediction_score: Optional[float]
    discourse_stance: Optional[str]
    detected_markers: Optional[List[Dict[str, Any]]]
    cultural_context_notes: Optional[str]
    origin: str
    is_synthetic: bool

class SubCountySignals(BaseModel):
    total: int
    fgm: int
    child_marriage: int
    advocacy: int

class StatsResponse(BaseModel):
    total_narratives: int
    by_language: Dict[str, int]
    by_category: Dict[str, int]
    by_sub_county: Dict[str, int]
    by_stance: Dict[str, int]
    signals_by_sub_county: Dict[str, SubCountySignals]
    by_consent: Dict[str, int]  # by status in the consent log, e.g. "granted" or "legacy_import"

class BatchImportRequest(BaseModel):
    source_org: SourceOrg = Field(default="Tareto Africa Trust", description="Partner CBO name")
    narratives: List[NarrativeSubmission] = Field(..., min_length=1, max_length=BATCH_MAX_ITEMS)

class BatchImportResponse(BaseModel):
    total_submitted: int
    imported_count: int
    rejected_count: int
    validation_report: Dict[str, Any]

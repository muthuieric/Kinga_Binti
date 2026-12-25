import uuid
from fastapi import APIRouter, HTTPException, Query, Response, status
from typing import Annotated, List, Optional, Dict, Any

from pydantic import AfterValidator

from ..schemas import (
    NOT_SURE,
    NewNarrative,
    SubmitResponse,
    NarrativeRecord,
    BatchImportRequest,
    BatchImportResponse,
    no_null_characters,
)
from ..config import settings
from ..nlp.classifier import classifier_engine
from ..database import (
    EVALUATED,
    GENERATED_SAMPLE,
    SHOWN,
    SYNTHETIC,
    NarrativeIdTaken,
    NarrativeWithdrawn,
    get_records,
    log_action,
    save_narrative_record,
    save_narrative_records_bulk,
)
from ..security import CurrentUser, may_see_analysis

router = APIRouter(prefix="/narratives", tags=["Narratives"])
NoNull = Annotated[str, AfterValidator(no_null_characters)]

ANALYSIS_FIELDS = (
    "prediction_label", "prediction_score", "discourse_stance", "detected_markers",
    "cultural_context_notes",
)


def without_analysis(record: Dict[str, Any]) -> Dict[str, Any]:
    return {**record, **dict.fromkeys(ANALYSIS_FIELDS)}


@router.post("/submit", response_model=SubmitResponse, status_code=status.HTTP_201_CREATED)
def submit_narrative(submission: NewNarrative, user: CurrentUser, response: Response):
    """
    Submits a field narrative with mandatory consent gating.
    Enforces Ubuntu-informed ethical model (Objective 3):
    1. Rejects submissions without explicit informed consent.
    2. Performs trilingual NLP discourse classification (Objective 1).
    3. Pseudonymises narrative and separates text from metadata.

    An app that got no answer can safely send the same `narrative_id` again: if it was stored, the
    answer is 200 with "existing" instead of 201. Once consent is withdrawn it is always 410.
    Field workers get no analysis back.
    """
    if not submission.consent_given:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informed consent is mandatory. No narrative can be stored or analysed without narrator consent."
        )

    # 1. Trilingual NLP Analysis
    analysis_result = classifier_engine.analyze_text(
        text=submission.narrative,
        language=submission.language
    )

    # 2. Prepare text and analysis
    narrative_doc = {
        "narrative": submission.narrative,
        "language": submission.language,
        "label": submission.label,
        "prediction_label": analysis_result["prediction_label"],
        "prediction_score": analysis_result["prediction_score"],
        "confidence_breakdown": analysis_result["confidence_breakdown"],
        "detected_markers": analysis_result["detected_markers"],
        "discourse_stance": analysis_result["discourse_stance"],
        "cultural_context_notes": analysis_result["cultural_context_notes"]
    }

    # 3. Prepare metadata
    metadata = {
        "age_band": submission.age_band,
        "gender": submission.gender,
        "sub_county": submission.sub_county,
        "source_org": submission.source_org,
        "consent_given": submission.consent_given
    }

    # 4. Save both, or neither
    narrative_id = str(submission.narrative_id or uuid.uuid4())
    try:
        stored_analysis = save_narrative_record(
            metadata=metadata, narrative_doc=narrative_doc, user=user,
            narrative_id=narrative_id, recorded_at=submission.recorded_at,
        )
    except NarrativeWithdrawn:
        raise HTTPException(
            status.HTTP_410_GONE,
            "Consent for this narrative was withdrawn, so it cannot be stored again.",
        )
    except NarrativeIdTaken:
        raise HTTPException(status.HTTP_409_CONFLICT, "Another narrative already has this ID.")

    if stored_analysis:
        response.status_code = status.HTTP_200_OK
        return SubmitResponse(
            message="This narrative was already stored.",
            narrative_id=narrative_id,
            status="existing",
            analysis=stored_analysis if may_see_analysis(user.role) else None,
        )
    return SubmitResponse(
        message="Narrative successfully validated, analysed and stored with consent audit trail.",
        narrative_id=narrative_id,
        status="created",
        analysis=analysis_result if may_see_analysis(user.role) else None,
    )


@router.post("/batch-import", response_model=BatchImportResponse, status_code=status.HTTP_201_CREATED)
def batch_import_narratives(request_data: BatchImportRequest, user: CurrentUser):
    """
    Imports a batch of qualitative field narratives from a CBO (e.g. Tareto Africa Trust).
    Computes inter-annotator agreement (Cohen's Kappa) and accuracy against ground truth (Objective 2).
    Enforces per-item consent verification (Objective 3).
    """
    imported_count = 0
    rejected_count = 0
    ground_truths = []
    predictions = []
    to_save = []

    for item in request_data.narratives:
        if not item.consent_given:
            rejected_count += 1
            continue

        # Run NLP
        analysis = classifier_engine.analyze_text(item.narrative, item.language)
        if item.label != NOT_SURE:
            ground_truths.append(item.label)
            predictions.append(analysis["prediction_label"])

        doc = {
            "narrative": item.narrative,
            "language": item.language,
            "label": item.label,
            "prediction_label": analysis["prediction_label"],
            "prediction_score": analysis["prediction_score"],
            "confidence_breakdown": analysis["confidence_breakdown"],
            "detected_markers": analysis["detected_markers"],
            "discourse_stance": analysis["discourse_stance"],
            "cultural_context_notes": analysis["cultural_context_notes"]
        }
        meta = {
            "age_band": item.age_band,
            "gender": item.gender,
            "sub_county": item.sub_county,
            "source_org": item.source_org or request_data.source_org,
            "consent_given": item.consent_given
        }
        to_save.append({"metadata": meta, "narrative_doc": doc})
        imported_count += 1

    if to_save:
        save_narrative_records_bulk(to_save, user=user, source="batch_import")

    validation_report = classifier_engine.compute_validation_metrics(ground_truths, predictions)

    return BatchImportResponse(
        total_submitted=len(request_data.narratives),
        imported_count=imported_count,
        rejected_count=rejected_count,
        validation_report=validation_report
    )


def _labelled(user: CurrentUser, include_synthetic: bool) -> List[Dict[str, Any]]:
    """What the analysis can be compared with. "Not sure" is no label to compare with."""
    records = get_records(user, EVALUATED + SYNTHETIC if include_synthetic else EVALUATED)
    return [r for r in records if r["label"] != NOT_SURE]


@router.get("/validation-report")
def get_corpus_validation_report(user: CurrentUser, include_synthetic: bool = False):
    """
    Computes agreement metrics across field narratives. Synthetic records are added on request;
    unverified ones never are.
    Directly evaluates Objective 2 (target F1 >= 0.75).
    """
    valid_records = _labelled(user, include_synthetic)
    gts = [r["label"] for r in valid_records]
    preds = [r["prediction_label"] for r in valid_records]

    return classifier_engine.compute_validation_metrics(gts, preds)


@router.post("/seed-corpus")
def seed_benchmark_corpus(user: CurrentUser, count: int = Query(50, ge=5, le=800)):
    """
    Seeds the repository with realistic Swahili and Maa field narratives from Narok & Kajiado Counties.
    Supports thesis benchmarking (Objective 1 & Objective 2).
    """
    if settings.IS_PRODUCTION:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sample data cannot be generated in production."
        )

    from ..nlp.corpus_generator import generate_benchmark_corpus
    samples = generate_benchmark_corpus(count)
    to_save = []

    for item in samples:
        analysis = classifier_engine.analyze_text(item["narrative"], item["language"])
        doc = {
            "narrative": item["narrative"],
            "language": item["language"],
            "label": item["label"],
            "prediction_label": analysis["prediction_label"],
            "prediction_score": analysis["prediction_score"],
            "confidence_breakdown": analysis["confidence_breakdown"],
            "detected_markers": analysis["detected_markers"],
            "discourse_stance": analysis["discourse_stance"],
            "cultural_context_notes": analysis["cultural_context_notes"]
        }
        meta = {
            "age_band": item["age_band"],
            "gender": item["gender"],
            "sub_county": item["sub_county"],
            "source_org": item["source_org"],
            "consent_given": item["consent_given"]
        }
        to_save.append({"metadata": meta, "narrative_doc": doc})

    if to_save:
        save_narrative_records_bulk(to_save, user=user, origin=GENERATED_SAMPLE, source=GENERATED_SAMPLE)
    inserted = len(to_save)

    return {
        "status": "success",
        "narratives_seeded": inserted,
        "message": f"Successfully generated and classified {inserted} field research narratives across Narok and Kajiado Counties."
    }


SUB_COUNTY_COORDS = {
    "Narok North": {"lat": -1.078, "lng": 35.871, "county": "Narok"},
    "Narok South": {"lat": -1.250, "lng": 35.700, "county": "Narok"},
    "Narok East": {"lat": -1.033, "lng": 36.216, "county": "Narok"},
    "Narok West": {"lat": -1.333, "lng": 35.166, "county": "Narok"},
    "Trans Mara West": {"lat": -1.183, "lng": 34.883, "county": "Narok"},
    "Trans Mara East": {"lat": -1.050, "lng": 35.083, "county": "Narok"},
    "Kajiado Central": {"lat": -1.850, "lng": 36.783, "county": "Kajiado"},
    "Kajiado North": {"lat": -1.383, "lng": 36.650, "county": "Kajiado"},
    "Kajiado South": {"lat": -2.683, "lng": 37.450, "county": "Kajiado"},
    "Kajiado East": {"lat": -1.550, "lng": 37.000, "county": "Kajiado"},
    "Kajiado West": {"lat": -1.833, "lng": 36.283, "county": "Kajiado"},
}


@router.get("/geographic-heatmap")
def get_geographic_heatmap(user: CurrentUser, include_synthetic: bool = False):
    """
    Returns aggregated spatial discourse prevalence across Narok & Kajiado Sub-Counties.
    Operationalises Section 5.2 & Objective 2 for GIS spatial risk mapping.
    """
    records = get_records(user, SHOWN + SYNTHETIC if include_synthetic else SHOWN)
    by_loc: Dict[str, List[Any]] = {}

    for r in records:
        loc = r.get("sub_county") or "Narok North"
        if loc not in by_loc:
            by_loc[loc] = []
        by_loc[loc].append(r)

    results = []
    for loc_name, coords in SUB_COUNTY_COORDS.items():
        loc_records = by_loc.get(loc_name, [])
        total = len(loc_records)
        fgm_count = sum(1 for r in loc_records if r.get("prediction_label") == "FGM")
        cm_count = sum(1 for r in loc_records if r.get("prediction_label") == "Child marriage")
        advocacy_count = sum(1 for r in loc_records if "Challenging" in (r.get("discourse_stance") or ""))

        results.append({
            "sub_county": loc_name,
            "county": coords["county"],
            "lat": coords["lat"],
            "lng": coords["lng"],
            "narrative_count": total,
            "fgm_prevalence_pct": round((fgm_count / total * 100), 1) if total > 0 else 0.0,
            "child_marriage_prevalence_pct": round((cm_count / total * 100), 1) if total > 0 else 0.0,
            "advocacy_prevalence_pct": round((advocacy_count / total * 100), 1) if total > 0 else 0.0,
            "dominant_practice": (
                "FGM" if fgm_count >= cm_count and fgm_count > 0 else
                "Child marriage" if cm_count > 0 else "None / Balanced"
            ),
            "risk_index": round((fgm_count + cm_count) / max(1, total), 2) if total > 0 else 0.1
        })

    return {
        "region": "Narok and Kajiado Counties, Kenya",
        "total_sub_counties": len(results),
        "data_points": results
    }


@router.get("/lexicon-evaluation")
def evaluate_lexicon(
    user: CurrentUser,
    groups: int = Query(5, ge=2, le=10, description="Groups to compare"),
    include_synthetic: bool = False,
):
    """
    Scores the current keyword lexicon against the human labels of field narratives (Objective 1 & 2).

    Nothing is trained, so this is not cross-validation. The groups, each with a similar mix of
    labels, only show how much the scores vary. Unlike the validation report, which uses the
    predictions stored with each narrative, this analyses every text again. Synthetic records are
    added on request; unverified ones never are.
    """
    records = _labelled(user, include_synthetic)
    result = {
        "method": "Fixed keyword lexicon scored against human labels. No model is trained.",
        "includes_synthetic": include_synthetic,
        "total_evaluated": len(records),
    }
    if len(records) < groups:
        return {
            **result,
            "status": "insufficient_data",
            "message": f"At least {groups} annotated field narratives are needed for {groups} groups.",
        }

    pairs = sorted(
        (r["label"], classifier_engine.analyze_text(r["narrative"], r["language"])["prediction_label"])
        for r in records
    )

    def score(part):
        metrics = classifier_engine.compute_validation_metrics(*map(list, zip(*part)))
        return {key: metrics[key] for key in ("accuracy", "macro_f1", "cohens_kappa")}

    # Sorted by label, so every n-th pair gives each group a similar mix.
    parts = [pairs[i::groups] for i in range(groups)]
    overall = score(pairs)
    return {
        **result,
        "status": "completed",
        **overall,
        "target_met": overall["macro_f1"] >= 0.75,
        "groups": [
            {"group": i, "size": len(part), **score(part)} for i, part in enumerate(parts, 1)
        ],
    }


@router.get("", response_model=List[NarrativeRecord])
def list_narratives(
    user: CurrentUser,
    language: Optional[NoNull] = Query(None, description="Filter by language (Swahili or Maa)"),
    sub_county: Optional[NoNull] = Query(None, description="Filter by sub-county"),
    category: Optional[NoNull] = Query(None, description="Filter by category (FGM, Child marriage, etc.)"),
    search: Optional[NoNull] = Query(None, max_length=200, description="Part of the narrative text or ID"),
    include_synthetic: bool = Query(False, description="Also return generated samples and test records"),
    limit: int = Query(50, ge=1, le=200, description="Narratives per page"),
    offset: int = Query(0, ge=0, le=1_000_000, description="Narratives to skip"),
):
    """
    Lists stored narratives, newest first, with optional filters for field validation (Objective 2).
    Returns one page; fewer narratives than `limit` means there are no more.
    """
    shows_analysis = may_see_analysis(user.role)
    if category and not shows_analysis:
        # The matches would give away the analysis.
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Your role cannot filter by category.")
    # This is the only way to read narrative texts besides the export, so it covers every read.
    log_action(user, "narratives_read", "narrative")
    records = get_records(
        user, SHOWN + SYNTHETIC if include_synthetic else SHOWN,
        language=language, sub_county=sub_county, category=category, search=search,
        limit=limit, offset=offset,
    )
    return records if shows_analysis else [without_analysis(r) for r in records]

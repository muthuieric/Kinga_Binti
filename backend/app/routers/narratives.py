import uuid
from collections import Counter

from fastapi import APIRouter, HTTPException, Query, Response, status
from typing import List, Dict, Any

from .. import schemas
from ..schemas import (
    NOT_SURE,
    NewNarrative,
    SubmitResponse,
    NarrativeRecord,
    BatchImportRequest,
    BatchImportResponse,
)
from ..agreement import summarize
from ..config import settings
from ..nlp import topic_model
from ..nlp.classifier import classifier_engine
from ..database import (
    EVALUATED,
    GENERATED_SAMPLE,
    SHOWN,
    SYNTHETIC,
    NarrativeIdTaken,
    NarrativeWithdrawn,
    count_reviews,
    get_answer_pairs,
    get_records,
    log_action,
    save_narrative_record,
    save_narrative_records_bulk,
)
from ..security import CurrentUser, guess_is_visible, may_see_analysis, may_see_unreviewed_guess
from ..signals import MIN_REVIEWED, count_signals, signals_by_sub_county
from .filters import RecordFilters

router = APIRouter(prefix="/narratives", tags=["Narratives"])

GUESS_FIELDS = (
    "prediction_label", "prediction_score", "discourse_stance", "detected_markers",
    "cultural_context_notes", "engine",
)
UNDER_18_REFUSED = (
    "Stories from anyone under 18 cannot be saved until the partner organisation has confirmed its rules."
)
ANALYSIS_FIELDS = (*GUESS_FIELDS, "review_status", "review_label", "review_stance")


def is_refused_age(age_band: str) -> bool:
    return age_band == schemas.UNDER_18 and not schemas.UNDER_18_CONFIRMED


def for_role(record: Dict[str, Any], role: str) -> Dict[str, Any]:
    """The record without what this role may not see (yet)."""
    if not may_see_analysis(role):
        return {**record, **dict.fromkeys(ANALYSIS_FIELDS)}
    if not guess_is_visible(role, record["review_status"]):
        # Nor what whoever recorded it had chosen, as in the review queue.
        # Nor that a colleague has answered already.
        return {**record, **dict.fromkeys(ANALYSIS_FIELDS), "review_status": "waiting", "label": None}
    return record


@router.post("/submit", response_model=SubmitResponse, status_code=status.HTTP_201_CREATED)
def submit_narrative(submission: NewNarrative, user: CurrentUser, response: Response):
    """
    Submits a field narrative with mandatory consent gating.
    Enforces Ubuntu-informed ethical model (Objective 3):
    1. Rejects submissions without explicit informed consent, and from narrators under 18 until the
       rules for them are confirmed.
    2. Performs trilingual NLP discourse classification (Objective 1).
    3. Pseudonymises narrative and separates text from metadata.

    An app that got no answer can safely send the same `narrative_id` again: if it was stored, the
    answer is 200 with "existing" instead of 201. Once consent is withdrawn it is always 410.
    Field workers and reviewers get no analysis back: nobody has reviewed the story yet.
    """
    if not submission.consent_given:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informed consent is mandatory. No narrative can be stored or analysed without narrator consent."
        )
    if is_refused_age(submission.age_band):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, UNDER_18_REFUSED)

    # 1. Trilingual NLP Analysis
    analysis_result = topic_model.analyze(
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
        "cultural_context_notes": analysis_result["cultural_context_notes"],
        "engine": analysis_result["engine"],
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
            analysis=stored_analysis if may_see_unreviewed_guess(user.role) else None,
        )
    return SubmitResponse(
        message="Narrative successfully validated, analysed and stored with consent audit trail.",
        narrative_id=narrative_id,
        status="created",
        analysis=analysis_result if may_see_unreviewed_guess(user.role) else None,
    )


@router.post("/batch-import", response_model=BatchImportResponse, status_code=status.HTTP_201_CREATED)
def batch_import_narratives(request_data: BatchImportRequest, user: CurrentUser):
    """
    Imports a batch of qualitative field narratives from a CBO (e.g. Tareto Africa Trust).
    Computes inter-annotator agreement (Cohen's Kappa) and accuracy against ground truth (Objective 2).
    Enforces per-item consent verification (Objective 3). Items from narrators under 18 are rejected
    too, until the rules for them are confirmed.
    """
    imported_count = 0
    rejected_count = 0
    ground_truths = []
    predictions = []
    to_save = []

    for item in request_data.narratives:
        if not item.consent_given or is_refused_age(item.age_band):
            rejected_count += 1
            continue

        # Run NLP
        analysis = topic_model.analyze(item.narrative, item.language)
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
            "cultural_context_notes": analysis["cultural_context_notes"],
            "engine": analysis["engine"],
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
    """
    What the analysis can be compared with. A reviewer's label replaces the one chosen when the
    narrative was recorded. "Not sure" is no label to compare with.
    """
    records = get_records(user, EVALUATED + SYNTHETIC if include_synthetic else EVALUATED)
    records = [{**r, "label": r["review_label"] or r["label"]} for r in records]
    return [r for r in records if r["label"] != NOT_SURE]


@router.get("/validation-report")
def get_corpus_validation_report(user: CurrentUser, include_synthetic: bool = False):
    """
    Computes agreement metrics across field narratives. Synthetic records are added on request;
    unverified ones never are.
    Directly evaluates Objective 2 (target F1 >= 0.75).

    `reviewed` says how many of the compared labels come from a reviewer, who did not see the
    analysis first; `reviews` counts all reviews, including those that cannot be compared.
    """
    valid_records = _labelled(user, include_synthetic)
    gts = [r["label"] for r in valid_records]
    preds = [r["prediction_label"] for r in valid_records]

    return {
        **classifier_engine.compute_validation_metrics(gts, preds),
        "by_language": classifier_engine.metrics_by_language(
            gts, preds, [r["language"] for r in valid_records]),
        "reviewed": sum(r["review_label"] is not None for r in valid_records),
        "reviews": count_reviews(user),
        # Between two reviewers; everything above is between people and the app.
        "agreement": summarize(get_answer_pairs(user)),
        "engines": dict(Counter(r["engine"] for r in valid_records)),
    }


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
        analysis = topic_model.analyze(item["narrative"], item["language"])
        doc = {
            "narrative": item["narrative"],
            "language": item["language"],
            "label": item["label"],
            "prediction_label": analysis["prediction_label"],
            "prediction_score": analysis["prediction_score"],
            "confidence_breakdown": analysis["confidence_breakdown"],
            "detected_markers": analysis["detected_markers"],
            "discourse_stance": analysis["discourse_stance"],
            "cultural_context_notes": analysis["cultural_context_notes"],
            "engine": analysis["engine"],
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
    What reviewers found in the narratives of each sub-county, as plain numbers. There is no risk
    level: the numbers show which narratives were recorded and reviewed, not what happens in a place.
    """
    signals = signals_by_sub_county(
        get_records(user, SHOWN + SYNTHETIC if include_synthetic else SHOWN)
    )
    return {
        "region": "Narok and Kajiado Counties, Kenya",
        "total_sub_counties": len(SUB_COUNTY_COORDS),
        "min_reviewed": MIN_REVIEWED,
        "data_points": [
            {"sub_county": name, **coords, **(signals.get(name) or count_signals([])).model_dump()}
            for name, coords in SUB_COUNTY_COORDS.items()
        ],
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
    filters: RecordFilters,
    include_synthetic: bool = Query(False, description="Also return generated samples and test records"),
    limit: int = Query(50, ge=1, le=200, description="Narratives per page"),
    offset: int = Query(0, ge=0, le=1_000_000, description="Narratives to skip"),
):
    """
    Lists stored narratives, newest first, with optional filters for field validation (Objective 2).
    Returns one page; fewer narratives than `limit` means there are no more.
    Reviewers get what the keywords suggest only for narratives with a review, and `category` finds
    only those for them.
    """
    if not may_see_analysis(user.role) and (filters.category or filters.label or filters.review_status):
        # The matches would give away the analysis, or what a reviewer decided.
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Your role cannot use this filter.")
    # Every way to read narrative texts is logged: this one, the review queue and the export.
    log_action(user, "narratives_read", "narrative")
    records = get_records(
        user, SHOWN + SYNTHETIC if include_synthetic else SHOWN, filters, limit=limit, offset=offset
    )
    return [for_role(r, user.role) for r in records]

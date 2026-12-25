"""
Long-running AI work: start a job here, then ask for it until it is completed or failed.

Models can take minutes on a CPU, longer than phones and proxies keep a request open. The jobs are
run by app/worker.py. A finished job is deleted after an hour.
"""

import uuid
from datetime import datetime
from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile, status
from pydantic import BaseModel

from ..database import NotReviewedYet, get_narrative_text, get_review_status
from ..jobs import TooManyJobs, add_job, get_job
from ..nlp.translator import check_availability
from ..security import CurrentUser, guess_is_visible, may_see_unreviewed_guess
from .transcribe import check_language, read_upload
from .translate import BatchTranslationRequest, TranslationRequest

router = APIRouter(prefix="/jobs", tags=["Jobs"])


REVIEW_FIRST = "Review this story first. The app's guess is shown only after a review."


class JobStarted(BaseModel):
    id: str
    status: Literal["queued"] = "queued"


class Job(BaseModel):
    id: str
    job_type: Literal["translate", "translate_batch", "transcribe", "classify"]
    status: Literal["queued", "running", "completed", "failed"]
    attempts: int
    max_attempts: int
    error_message: Optional[str]
    created_at: datetime
    updated_at: datetime
    started_at: Optional[datetime]
    finished_at: Optional[datetime]
    result: Optional[Dict[str, Any]]


class ClassifyRequest(BaseModel):
    narrative_id: uuid.UUID


def _start(user, job_type: str, payload: Dict[str, Any], file: Optional[bytes] = None) -> JobStarted:
    try:
        return JobStarted(id=add_job(user, job_type, payload, file))
    except TooManyJobs as exc:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, str(exc), {"Retry-After": "30"})


def _refuse_without_translator() -> None:
    report = check_availability()
    if not report["enabled"] or report["missing_dependencies"]:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, report["reason"])


@router.post("/translate", status_code=status.HTTP_202_ACCEPTED)
def start_translation(request: TranslationRequest, user: CurrentUser) -> JobStarted:
    """The result is the translation, its languages and license, and whether a speaker must check it."""
    _refuse_without_translator()
    return _start(user, "translate", request.model_dump())


@router.post("/translate/batch", status_code=status.HTTP_202_ACCEPTED)
def start_batch_translation(request: BatchTranslationRequest, user: CurrentUser) -> JobStarted:
    _refuse_without_translator()
    return _start(user, "translate_batch", request.model_dump())


@router.post("/transcribe", status_code=status.HTTP_202_ACCEPTED)
def start_transcription(
    user: CurrentUser, audio: UploadFile = File(...), language: str = Form("english", pattern=r"^\w{0,20}$")
) -> JobStarted:
    """The result has the transcript, language and model. The recording is deleted afterwards."""
    check_language(language)
    return _start(user, "transcribe", {"language": language}, read_upload(audio))


@router.post("/classify", status_code=status.HTTP_202_ACCEPTED)
def start_classification(request: ClassifyRequest, user: CurrentUser) -> JobStarted:
    """
    Analyses a stored narrative with the current lexicon. The stored analysis does not change.
    409 for reviewers while the narrative has no review.
    """
    try:
        stored = get_narrative_text(str(request.narrative_id), user)
    except NotReviewedYet:
        raise HTTPException(status.HTTP_409_CONFLICT, REVIEW_FIRST)
    if stored is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There is no such narrative.")
    return _start(
        user, "classify", {"narrative_id": str(request.narrative_id), "role": user.role}
    )


@router.get("/{job_id}")
def read_job(job_id: uuid.UUID, user: CurrentUser, response: Response) -> Job:
    """Only for the user who started the job."""
    job = get_job(job_id, user)
    if job is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "This job does not exist or was deleted after an hour."
        )
    if job["job_type"] == "classify" and job["result"] and not may_see_unreviewed_guess(user.role):
        # The user may have had another role when the job was started.
        review_status = get_review_status(job["result"]["narrative_id"], user)
        if review_status is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "There is no such narrative.")
        if not guess_is_visible(user.role, review_status):
            raise HTTPException(status.HTTP_409_CONFLICT, REVIEW_FIRST)
    response.headers["Cache-Control"] = "no-store"
    return Job(**job)

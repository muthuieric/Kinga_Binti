import logging

from fastapi import APIRouter, HTTPException, Query, status

from ..database import (
    StorageError, check_consent_log, delete_narrative_record, get_consents, log_action,
)
from ..security import CurrentUser

logger = logging.getLogger("ethics")

router = APIRouter(prefix="/ethics", tags=["Consent"])


@router.get("/audit-ledger")
def get_consent_audit_ledger(
    user: CurrentUser,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0, le=1_000_000),
):
    """
    One page of what the consent log says about each narrative of the user's organization. This is not a legal
    assessment, and nobody has checked independently that a narrator consented.
    """
    log_action(user, "consent_ledger_read", "consent")
    total, rows = get_consents(user, limit, offset)
    ledger = [
        {**r, "pseudonymised_token": f"KB-NAR-{r['narrative_id'][:8].upper()}"}
        for r in rows
    ]
    return {"total_records": total, "audit_ledger": ledger}


@router.get("/ledger-check")
def check_ledger(user: CurrentUser):
    """
    Recalculates the signatures of the whole consent log. See consent_log.check for the statuses,
    and for what a check cannot show.
    """
    log_action(user, "consent_log_checked", "consent")
    # No numbers: the log is shared by all organizations.
    return {"status": check_consent_log()["status"]}


@router.post("/withdraw-consent/{narrative_id}")
def withdraw_consent(narrative_id: str, user: CurrentUser):
    """
    Right-to-be-forgotten / Consent revocation endpoint.
    Purges the narrative upon community or narrator request. Replies "revoked" only
    once the deletion is committed; 404 if there was nothing to delete, otherwise 503.
    """
    try:
        found = delete_narrative_record(narrative_id, user)
    except StorageError:
        logger.exception("Consent withdrawal failed for narrative %s", narrative_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The record could not be deleted because of a database error."
        )

    if not found:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No stored narrative has this ID."
        )

    return {
        "status": "revoked",
        "message": f"Consent withdrawn. Narrative {narrative_id} was deleted.",
    }

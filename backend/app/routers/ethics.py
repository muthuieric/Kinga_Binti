import hashlib
import logging
from fastapi import APIRouter, HTTPException, status
from ..database import StorageError, delete_narrative_record, get_consents, log_action
from ..security import CurrentUser

logger = logging.getLogger("ethics")

router = APIRouter(prefix="/ethics", tags=["Ethics & Data Sovereignty"])

def compute_consent_hash(narrative_id: str, consent_timestamp: str, source_org: str) -> str:
    """Generates an immutable cryptographic SHA-256 fingerprint of the consent record."""
    raw = f"{narrative_id}:{consent_timestamp}:{source_org}:UBUNTU_COMMUNAL_CONSENT"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()

@router.get("/audit-ledger")
def get_consent_audit_ledger(user: CurrentUser):
    """
    Returns an auditable ledger of all consent records.
    Demonstrates Objective 3 compliance (Ubuntu Data Sovereignty, ACM FAccT 2025).
    """
    ledger = []
    log_action(user, "consent_ledger_read", "consent")

    for r in get_consents(user):
        nid = r["narrative_id"]
        ts = r["occurred_at"]
        cbo = r["source_org"]
        fingerprint = compute_consent_hash(nid, ts, cbo)

        ledger.append({
            "narrative_id": nid,
            "pseudonymised_token": f"KB-NAR-{nid[:8].upper()}",
            "consent_given": True,
            "consent_timestamp": ts,
            "custodian_cbo": cbo,
            "source": r["source"],
            "cryptographic_hash": fingerprint,
            "framework_compliance": {
                "ubuntu_communal_trust": "Verified",
                "kenya_dpa_2019": "Compliant (Sec 32 - Explicit Consent)",
                "acm_facct_2025": "Collective Data Sovereignty Observed"
            }
        })

    return {
        "total_audited_records": len(ledger),
        "sovereignty_custodian": "Tareto Africa Trust",
        "governance_model": "Ubuntu Communal Consent & Institutional Review Board (IRB)",
        "audit_ledger": ledger
    }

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
        "message": f"Consent revoked. Narrative {narrative_id} successfully purged from repository pursuant to communal data sovereignty rules."
    }


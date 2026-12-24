"""
The signed log of consent events.

Each event is signed when it is written: an HMAC-SHA256 with CONSENT_SIGNING_KEY over the event and
the signature before it. Without the key, nobody can change, insert, remove or reorder signed events
unnoticed, not even the owner of the database.

What a check cannot show:
- That the newest events are missing, because nothing follows them. Compare the last signature with
  one that was noted elsewhere (python -m scripts.check_consent_log prints it).
- Whether events from before signing were right. The first signature covers them as they were then.
- Whether a narrator really consented. The log shows what was recorded, not that it is true.
"""

import hashlib
import hmac
import json
from datetime import datetime, timezone
from typing import Any, Dict, Optional, Union

import psycopg
from psycopg.rows import dict_row

from .config import settings

GRANTED = "granted"
WITHDRAWN = "withdrawn"

_COLUMNS = "id, narrative_id::text, event, occurred_at, source, org_id::text, key_id, signature"


def _hmac(text: str) -> str:
    key = settings.CONSENT_SIGNING_KEY
    if not key:
        raise RuntimeError("CONSENT_SIGNING_KEY is not set (see .env.example).")
    return hmac.new(key.encode(), text.encode(), hashlib.sha256).hexdigest()


def _key_id() -> str:
    """Tells which key made a signature, without revealing it."""
    return _hmac("key-id")[:8]


def _utc(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat(timespec="microseconds")


def _sign(previous: str, event: Dict[str, Any]) -> str:
    fields = [event[k] for k in ("narrative_id", "event", "source", "org_id")]
    return _hmac(json.dumps(["consent-event", previous, _utc(event["occurred_at"]), *fields]))


class _Unsigned:
    """Digest of the events without a signature. The first signed event follows it."""

    def __init__(self) -> None:
        self._hash = hashlib.sha256()

    def add(self, event: Dict[str, Any]) -> None:
        fields = [event[k] for k in ("id", "narrative_id", "event", "source", "org_id")]
        self._hash.update(json.dumps([_utc(event["occurred_at"]), *fields]).encode() + b"\n")

    def digest(self) -> str:
        return "unsigned:" + self._hash.hexdigest()


def add_event(
    conn: psycopg.Connection,
    narrative_id: str,
    event: str,
    *,
    source: str,
    org_id: Optional[str],
    occurred_at: Union[datetime, str, None] = None,
) -> None:
    """Signs an event and adds it to the caller's transaction."""
    cursor = conn.cursor(row_factory=dict_row)
    # One at a time until the transaction ends, so that every event follows the one before it.
    cursor.execute("SELECT pg_advisory_xact_lock(hashtext('consent_events'))")
    last = cursor.execute(
        "SELECT signature FROM consent_events WHERE signature IS NOT NULL ORDER BY id DESC LIMIT 1"
    ).fetchone()
    if last:
        previous = last["signature"]
    else:
        unsigned = _Unsigned()
        for row in cursor.execute(f"SELECT {_COLUMNS} FROM consent_events ORDER BY id").fetchall():
            unsigned.add(row)
        previous = unsigned.digest()
    # Read back from PostgreSQL, so that what is signed is exactly what is stored.
    row = cursor.execute(
        "SELECT %s::uuid::text AS narrative_id, %s::text AS event, %s::text AS source,"
        " %s::uuid::text AS org_id, COALESCE(%s::timestamptz, now()) AS occurred_at",
        (narrative_id, event, source, org_id, occurred_at),
    ).fetchone()
    cursor.execute(
        """
        INSERT INTO consent_events
            (narrative_id, event, source, org_id, occurred_at, key_id, signature)
        VALUES (%(narrative_id)s, %(event)s, %(source)s, %(org_id)s, %(occurred_at)s,
                %(key_id)s, %(signature)s)
        """,
        {**row, "key_id": _key_id(), "signature": _sign(previous, row)},
    )


def check(conn: psycopg.Connection) -> Dict[str, Any]:
    """
    Recalculates all signatures. `status` is one of:

    - "intact": every signature matches
    - "altered": the log was changed at or before the event `first_problem`
    - "other_key": some events were signed with another key, so they cannot be checked
    - "unsigned": there are no signed events yet
    """
    rows = conn.cursor(row_factory=dict_row).execute(
        f"SELECT {_COLUMNS} FROM consent_events ORDER BY id"
    ).fetchall()
    unsigned = _Unsigned()
    signed = []
    for row in rows:
        if row["signature"] is None:
            unsigned.add(row)
        else:
            signed.append(row)

    status, first_problem = "intact" if signed else "unsigned", None
    previous = unsigned.digest()
    for row in signed:
        if row["key_id"] != _key_id():
            status, first_problem = "other_key", first_problem or row["id"]
        elif not hmac.compare_digest(_sign(previous, row), row["signature"]):
            status, first_problem = "altered", row["id"]
            break
        previous = row["signature"]
    return {
        "status": status,
        "signed": len(signed),
        "unsigned": len(rows) - len(signed),
        "first_problem": first_problem,
        "last_signature": signed[-1]["signature"] if signed else None,
    }

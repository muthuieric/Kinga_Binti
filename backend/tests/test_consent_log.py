"""The consent ledger must say only what the log shows, and changes to the log must be noticed."""

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import consent_log, database
from app.config import settings
from app.main import app
from app.security import check_settings
from test_storage import SUBMISSION

client = TestClient(app)


def submit():
    return client.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"]


def ledger():
    body = client.get("/api/ethics/audit-ledger").json()
    assert body["total_records"] == len(body["audit_ledger"])
    return {r["narrative_id"]: r for r in body["audit_ledger"]}


def check():
    return client.get("/api/ethics/ledger-check").json()["status"]


@pytest.fixture
def tamper(owner):
    """Runs SQL as someone who controls the database server and switched off its protections."""

    def run(sql, params=()):
        with owner.transaction():
            owner.execute("SET LOCAL session_replication_role = replica")
            assert owner.execute(sql, params).rowcount

    return run


def insert(conn, nid, admin, **kwargs):
    doc = {
        "narrative": "Simulizi", "language": "Swahili", "label": "None",
        "prediction_label": "None", "prediction_score": 0.5, "discourse_stance": "Needs review",
    }
    database.insert_narrative(conn, nid, SUBMISSION, doc, org_id=admin["org_id"], **kwargs)


def test_the_status_comes_from_the_events(log_in, tamper):
    granted, withdrawn, unknown = submit(), submit(), submit()
    old, sample = "11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"
    with database.transaction() as conn:
        insert(conn, old, log_in, origin="unverified", source="legacy_import")
        insert(conn, sample, log_in, origin="generated_sample", source="generated_sample")
    client.post(f"/api/ethics/withdraw-consent/{withdrawn}")
    tamper("DELETE FROM consent_events WHERE narrative_id = %s", (unknown,))

    rows = ledger()
    assert {nid: r["status"] for nid, r in rows.items()} == {
        granted: "granted", withdrawn: "withdrawn", unknown: "no_record", old: "legacy_import",
        sample: "synthetic",
    }
    # Of a withdrawn narrative, only the ID and the times are left.
    assert rows[withdrawn]["custodian_cbo"] is None
    assert rows[withdrawn]["consent_timestamp"] < rows[withdrawn]["withdrawn_at"]
    assert rows[unknown]["consent_timestamp"] is rows[unknown]["signature"] is None

    shown = client.get("/api/narratives?include_synthetic=true").json()
    assert {r["narrative_id"]: r["consent_status"] for r in shown} == {
        granted: "granted", unknown: "no_record", old: "legacy_import", sample: "synthetic",
    }
    assert {r["narrative_id"] for r in shown if r["consent_given"]} == {granted, old}
    assert client.get("/api/stats").json()["by_consent"] == {
        "granted": 1, "no_record": 1, "legacy_import": 1,
    }


def test_nothing_claims_compliance_or_verification():
    submit()
    text = client.get("/api/ethics/audit-ledger").text.lower()
    for claim in ("complian", "verified", "observed", "dpa", "irb"):
        assert claim not in text


def test_the_signature_is_stored_when_the_event_is_written(owner, monkeypatch):
    nid = submit()
    stored = owner.execute("SELECT signature FROM consent_events").fetchone()[0]

    def fail(*_):
        raise AssertionError("reading the ledger must not calculate signatures")

    monkeypatch.setattr(consent_log, "_hmac", fail)
    assert ledger()[nid]["signature"] == stored


def test_an_unchanged_log_is_intact():
    assert check() == "unsigned"
    first = submit()
    submit()
    client.post("/api/narratives/seed-corpus?count=5")
    client.post(f"/api/ethics/withdraw-consent/{first}")
    assert check() == "intact"


@pytest.mark.parametrize(
    "change",
    [
        "UPDATE consent_events SET occurred_at = occurred_at - interval '1 day' WHERE narrative_id = %s",
        "UPDATE consent_events SET narrative_id = gen_random_uuid() WHERE narrative_id = %s",
        "UPDATE consent_events SET event = 'withdrawn' WHERE narrative_id = %s",
        "UPDATE consent_events SET source = 'batch_import' WHERE narrative_id = %s",
        "UPDATE consent_events SET org_id = NULL WHERE narrative_id = %s",
        "UPDATE consent_events SET signature = repeat('0', 64) WHERE narrative_id = %s",
        "DELETE FROM consent_events WHERE narrative_id = %s",
    ],
)
def test_any_change_to_a_signed_event_is_noticed(tamper, change):
    submit()
    nid = submit()
    submit()
    tamper(change, (nid,))
    assert check() == "altered"


def add_unsigned(owner):
    """Adds two events like those from before migration 0005."""
    constraint = "CHECK (key_id IS NOT NULL AND signature IS NOT NULL) NOT VALID"
    with owner.transaction():
        owner.execute("ALTER TABLE consent_events DROP CONSTRAINT consent_events_signed")
        owner.execute(
            "INSERT INTO consent_events (narrative_id, event, source)"
            " SELECT gen_random_uuid(), 'granted', 'legacy_import' FROM generate_series(1, 2)"
        )
        owner.execute(f"ALTER TABLE consent_events ADD CONSTRAINT consent_events_signed {constraint}")


def test_old_events_stay_unsigned_but_later_changes_to_them_are_noticed(owner, tamper):
    add_unsigned(owner)
    assert check() == "unsigned"
    submit()
    with database.transaction() as conn:
        result = consent_log.check(conn)
    assert (result["status"], result["signed"], result["unsigned"]) == ("intact", 1, 2)

    tamper("DELETE FROM consent_events WHERE id = (SELECT min(id) FROM consent_events)")
    assert check() == "altered"


def test_an_unsigned_event_cannot_be_slipped_in(owner):
    submit()
    with pytest.raises(database.StorageError, match="consent_events_signed"):
        with database.transaction() as conn:
            conn.execute(
                "INSERT INTO consent_events (narrative_id, event, source)"
                " VALUES (gen_random_uuid(), 'granted', 'api')"
            )
    add_unsigned(owner)
    assert check() == "altered"


def test_another_key_is_not_mistaken_for_tampering(monkeypatch):
    submit()
    monkeypatch.setattr(settings, "CONSENT_SIGNING_KEY", "another-key-" * 4)
    assert check() == "other_key"
    submit()  # the log goes on with the new key
    assert check() == "other_key"


def test_times_are_signed_as_stored(owner, log_in):
    moment = datetime(2026, 10, 8, 12, 30, 0, 123456, tzinfo=timezone.utc)
    with database.transaction() as conn:
        insert(
            conn, "11111111-1111-4111-8111-111111111111", log_in,
            origin="field", source="api", collected_at=moment,
        )
    # Another time zone in the session must not matter.
    owner.execute("SET timezone = 'Africa/Nairobi'")
    try:
        assert consent_log.check(owner)["status"] == "intact"
    finally:
        owner.execute("RESET timezone")


@pytest.mark.parametrize("key", ["", "short", "change-me-" * 5, None])
def test_the_api_needs_a_signing_key_of_its_own(monkeypatch, key):
    monkeypatch.setattr(settings, "COOKIE_SECURE", True)
    check_settings()
    monkeypatch.setattr(settings, "CONSENT_SIGNING_KEY", settings.JWT_SECRET_KEY if key is None else key)
    with pytest.raises(RuntimeError, match="CONSENT_SIGNING_KEY"):
        check_settings()


def test_the_ledger_comes_in_pages():
    ids = [client.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"] for _ in range(5)]
    assert client.post(f"/api/ethics/withdraw-consent/{ids[0]}").status_code == 200
    pages = [
        client.get("/api/ethics/audit-ledger", params={"limit": 2, "offset": n}).json() for n in (0, 2, 4, 6)
    ]
    assert [p["total_records"] for p in pages] == [5] * 4  # also the withdrawn one
    assert [len(p["audit_ledger"]) for p in pages] == [2, 2, 1, 0]
    # The withdrawal is the newest event.
    assert [r["narrative_id"] for p in pages for r in p["audit_ledger"]] == [ids[0], *ids[:0:-1]]

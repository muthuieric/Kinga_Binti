"""All-or-nothing saves, database rules, and honest errors when PostgreSQL fails."""

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg_pool import ConnectionPool

from app import database, setup_database
from app.main import app

client = TestClient(app)

SUBMISSION = {
    "narrative": "Simulizi ya majaribio",
    "language": "Swahili",
    "age_band": "18–25",
    "gender": "Female",
    "sub_county": "Narok North",
    "source_org": "Test CBO",
    "label": "None",
    "consent_given": True,
}
READ_ROUTES = [
    "/api/narratives",
    "/api/stats",
    "/api/export",
    "/api/ethics/audit-ledger",
    "/api/narratives/validation-report",
    "/api/narratives/geographic-heatmap",
    "/api/narratives/lexicon-evaluation",
    "/api/health/ready",
]


def submit(**changes):
    return client.post("/api/narratives/submit", json={**SUBMISSION, **changes})


@pytest.fixture
def postgres_down(monkeypatch):
    """The app's pool, but with every connection attempt refused."""
    pool = ConnectionPool("host=127.0.0.1 port=1", min_size=0, max_size=4, timeout=0.3, open=True)
    monkeypatch.setattr(database, "_pool", pool)
    yield
    pool.close()


@pytest.mark.parametrize("table", ["narratives", "narrative_contents", "consent_events"])
def test_a_failed_save_leaves_nothing_behind(break_step, row_counts, table):
    repair = break_step("INSERT", table)
    res = submit()
    assert res.status_code == 503
    assert "secret" not in res.text
    batch = client.post("/api/narratives/batch-import", json={"narratives": [SUBMISSION] * 3})
    assert batch.status_code == 503
    assert row_counts() == (0, 0, 0, 0)

    repair()
    assert submit().status_code == 201
    assert row_counts() == (1, 1, 1, 0)


def test_outage_is_503_on_every_route(postgres_down):
    for route in READ_ROUTES:
        assert client.get(route).status_code == 503, route
    assert submit().status_code == 503
    # The process itself is still alive.
    assert client.get("/api/health").status_code == 200


def test_the_api_does_not_start_without_postgres(monkeypatch):
    monkeypatch.setattr(database, "_pool", None)
    monkeypatch.setattr(database, "STARTUP_TIMEOUT_SECONDS", 1)
    monkeypatch.setattr(database.settings, "POSTGRES_PORT", 1)
    with pytest.raises(database.StorageError, match="not reachable"):
        with TestClient(app):
            pass


def test_the_api_does_not_start_on_an_empty_database(monkeypatch):
    monkeypatch.setattr(database, "_pool", None)
    monkeypatch.setattr(database.settings, "POSTGRES_DB", "postgres")
    with pytest.raises(database.StorageError, match="setup_database"):
        database.open_pool()


def test_setup_refuses_placeholder_passwords(monkeypatch):
    monkeypatch.setattr(database.settings, "POSTGRES_APP_PASSWORD", "change-me")
    with pytest.raises(SystemExit, match="POSTGRES_APP_PASSWORD"):
        setup_database.setup_database()


def refused(sql, error, params=()):
    with pytest.raises(database.StorageError) as caught:
        with database.transaction() as conn:
            conn.execute(sql, params)
    assert isinstance(caught.value.__cause__, error), caught.value.__cause__


def test_the_database_itself_refuses_orphans_and_edits(owner, row_counts):
    nid = submit().json()["narrative_id"]
    refused("DELETE FROM narrative_contents", psycopg.errors.ForeignKeyViolation)
    refused(
        "INSERT INTO narratives (id, age_band, gender, sub_county, source_org, origin)"
        " VALUES (gen_random_uuid(), '50+', 'Male', 'Narok East', 'X', 'automated_test')",
        psycopg.errors.ForeignKeyViolation,
    )
    denied = psycopg.errors.InsufficientPrivilege
    refused("UPDATE narrative_contents SET body = 'changed'", denied)
    refused("UPDATE narratives SET origin = 'automated_test'", denied)
    refused("DELETE FROM consent_events", denied)
    refused("DROP TABLE narratives", denied)
    # Not even the owner can rewrite the consent log by accident.
    with pytest.raises(psycopg.errors.RaiseException, match="append-only"):
        owner.execute("DELETE FROM consent_events")

    assert client.post(f"/api/ethics/withdraw-consent/{nid}").status_code == 200
    with pytest.raises(database.StorageError, match="withdrawn"):
        with database.transaction() as conn:
            doc = {
                "narrative": "Simulizi", "language": "Swahili", "label": "None",
                "prediction_label": "None", "prediction_score": 0.5,
                "discourse_stance": "Needs review",
            }
            database.insert_narrative(conn, nid, SUBMISSION, doc, origin="field", source="api")
    assert row_counts() == (0, 0, 1, 1)


def test_synthetic_and_unverified_records_are_filtered(owner):
    submit(narrative="Simulizi ya kweli")
    client.post("/api/narratives/seed-corpus?count=5")
    submit(narrative="Haijathibitishwa")  # unverified records normally come from the import
    owner.execute(
        "UPDATE narratives SET origin = 'unverified' WHERE id ="
        " (SELECT narrative_id FROM narrative_contents WHERE body = 'Haijathibitishwa')"
    )

    def total(route, key):
        both = [client.get(f"/api{route}{q}").json() for q in ("", "?include_synthetic=true")]
        return [len(r) if key is None else r[key] for r in both]

    assert total("/narratives", None) == [2, 7]
    assert total("/export", None) == [2, 7]
    assert total("/stats", "total_narratives") == [2, 7]
    assert total("/narratives/validation-report", "total_evaluated") == [1, 6]
    # Consent can be withdrawn for anything stored, so the ledger lists everything.
    assert client.get("/api/ethics/audit-ledger").json()["total_audited_records"] == 7
    origins = {r["origin"]: r["is_synthetic"] for r in client.get("/api/narratives?include_synthetic=true").json()}
    assert origins == {"field": False, "unverified": False, "generated_sample": True}

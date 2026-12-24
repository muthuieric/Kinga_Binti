"""
Consent withdrawal must report "revoked" only when the data is really gone.

Runs on the temporary stores from conftest.py and a fake PostgreSQL driver.
"""

import sys
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import database
from app.routers import ethics

app = FastAPI()
app.include_router(ethics.router, prefix="/api")
client = TestClient(app)

METADATA = {
    "age_band": "26–35",
    "gender": "Female",
    "sub_county": "Narok North",
    "source_org": "Test CBO",
    "consent_given": True,
}


@pytest.fixture
def nid():
    return database.save_narrative_record(METADATA, {"narrative": "Simulizi", "language": "Swahili"})


def withdraw(nid):
    return client.post(f"/api/ethics/withdraw-consent/{nid}")


def stored_ids():
    database._invalidate_records_cache()
    return [r["narrative_id"] for r in database.get_all_records()]


def assert_refused(res):
    assert res.status_code == 503
    assert "revoked" not in res.text
    assert "secret" not in res.text  # internal error text stays in the server log


def fail(*args, **kwargs):
    raise RuntimeError("secret")


def test_success_removes_the_record_from_both_stores(nid):
    res = withdraw(nid)
    assert res.status_code == 200
    assert res.json()["status"] == "revoked"
    assert stored_ids() == []
    assert database._load_json_docs() == []


def test_unknown_id_is_not_reported_as_revoked(nid):
    res = withdraw("no-such-id")
    assert res.status_code == 404
    assert "revoked" not in res.text
    assert stored_ids() == [nid]


def test_text_without_metadata_can_still_be_withdrawn(nid):
    with database.sqlite3.connect(database.settings.SQLITE_PATH) as conn:
        conn.execute("DELETE FROM narrative_metadata")
    assert withdraw(nid).json()["status"] == "revoked"
    assert database._load_json_docs() == []
    assert withdraw(nid).status_code == 404


def test_document_store_failure_rolls_back_and_can_be_retried(nid, monkeypatch):
    with monkeypatch.context() as m:
        m.setattr(database, "_write_json_docs", fail)
        assert_refused(withdraw(nid))
    assert stored_ids() == [nid]
    assert withdraw(nid).json()["status"] == "revoked"
    assert stored_ids() == []


@pytest.mark.parametrize("failing_step", ["connect", "execute", "commit"])
def test_postgres_failure_is_an_error(nid, monkeypatch, failing_step):
    calls = []

    def step(name):
        def run(*args, **kwargs):
            calls.append(name)
            if name == failing_step:
                fail()
        return run

    conn = SimpleNamespace(
        cursor=lambda: SimpleNamespace(execute=step("execute"), rowcount=1),
        commit=step("commit"),
        rollback=step("rollback"),
        close=step("close"),
    )

    def connect(**kwargs):
        step("connect")()
        return conn

    monkeypatch.setitem(sys.modules, "psycopg2", SimpleNamespace(connect=connect))
    monkeypatch.setattr(database, "_use_sqlite_fallback", False)

    assert_refused(withdraw(nid))
    if failing_step != "connect":
        assert calls[-2:] == ["rollback", "close"]

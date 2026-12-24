"""Storage failures must be loud: no silent overwrite, and no outage shown as "no records"."""

import json
import os
import stat
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import database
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
]


def docs_path():
    return database.settings.JSON_DOCS_PATH


def assert_reads_fail():
    for route in READ_ROUTES:
        res = client.get(route)
        assert res.status_code == 503, route
        assert "secret" not in res.text


@pytest.mark.parametrize("damaged", ['[{"narrative": "cut off', '{"not": "a list"}', ""])
def test_damaged_json_is_reported_and_never_overwritten(damaged):
    with open(docs_path(), "w") as f:
        f.write(damaged)
    assert client.post("/api/narratives/submit", json=SUBMISSION).status_code == 503
    assert client.post("/api/ethics/withdraw-consent/x").status_code == 503
    assert_reads_fail()
    with open(docs_path()) as f:
        assert f.read() == damaged


def test_json_is_written_atomically_and_privately(monkeypatch):
    os.chmod(docs_path(), 0o666)
    assert client.post("/api/narratives/submit", json=SUBMISSION).status_code == 201
    assert stat.S_IMODE(os.stat(docs_path()).st_mode) == 0o600
    before = database._load_json_docs()

    # A crash halfway through a write leaves the old file complete and no temporary copy.
    def crash(docs, f, **kwargs):
        f.write("[{")
        raise OSError("disk full")

    monkeypatch.setattr(database.json, "dump", crash)
    with pytest.raises(OSError):
        database._write_json_docs([])
    with open(docs_path()) as f:
        assert json.load(f) == before
    assert not [n for n in os.listdir(os.path.dirname(docs_path())) if n.startswith(".narratives")]


def test_postgres_outage_is_503(monkeypatch):
    monkeypatch.setattr(database, "_use_sqlite_fallback", False)  # connect() is refused by conftest
    assert_reads_fail()


def test_mongo_outage_is_503(monkeypatch):
    def find(*args):
        raise RuntimeError("secret")

    db = SimpleNamespace(narratives=SimpleNamespace(find=find))
    monkeypatch.setattr(database, "_use_json_fallback", False)
    monkeypatch.setattr(database, "_mongo_client", {database.settings.MONGO_DB: db})
    assert_reads_fail()

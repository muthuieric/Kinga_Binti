"""Consent withdrawal must report "revoked" only when the data is really gone."""

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.main import app
from test_storage import SUBMISSION, postgres_down  # noqa: F401 (fixture)

client = TestClient(app)


@pytest.fixture
def nid():
    return client.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"]


def withdraw(nid):
    return client.post(f"/api/ethics/withdraw-consent/{nid}")


def assert_refused(res):
    assert res.status_code == 503
    assert "revoked" not in res.text
    assert "secret" not in res.text  # internal error text stays in the server log


def test_success_removes_everything_but_the_proof(nid, row_counts):
    res = withdraw(nid)
    assert res.status_code == 200
    assert res.json()["status"] == "revoked"
    assert row_counts() == (0, 0, 1, 1)
    assert withdraw(nid).status_code == 404


@pytest.mark.parametrize("unknown", ["no-such-id", "00000000-0000-0000-0000-000000000000"])
def test_unknown_id_is_not_reported_as_revoked(nid, row_counts, unknown):
    res = withdraw(unknown)
    assert res.status_code == 404
    assert "revoked" not in res.text
    assert row_counts() == (1, 1, 1, 0)


@pytest.mark.parametrize(
    "step",
    [("DELETE", "narratives"), ("DELETE", "narrative_contents"), ("INSERT", "consent_events")],
    ids=" ".join,
)
def test_a_failure_at_any_step_changes_nothing_and_can_be_retried(nid, break_step, row_counts, step):
    repair = break_step(*step)
    assert_refused(withdraw(nid))
    assert row_counts() == (1, 1, 1, 0)
    repair()
    assert withdraw(nid).json()["status"] == "revoked"
    assert row_counts() == (0, 0, 1, 1)


def test_outage_is_an_error(nid, postgres_down):  # noqa: F811
    assert_refused(withdraw(nid))


def test_simultaneous_withdrawals_log_one_event(nid, row_counts):
    with ThreadPoolExecutor(8) as pool:
        codes = sorted(r.status_code for r in pool.map(withdraw, [nid] * 8))
    assert codes == [200] + [404] * 7
    assert row_counts() == (0, 0, 1, 1)

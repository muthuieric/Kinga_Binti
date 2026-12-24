"""Narratives that an app sends again, because it was offline or never got the answer."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.main import app
from test_storage import SUBMISSION

client = TestClient(app)
ID = "6f0b1f9e-5f0c-4a53-9d8a-0c2f3f0d1e11"


def submit(headers=None, path="/api/narratives/submit", **changes):
    return client.post(path, json={**SUBMISSION, "narrative_id": ID, **changes}, headers=headers)


def withdraw():
    return client.post(f"/api/ethics/withdraw-consent/{ID}")


@pytest.mark.parametrize("path", ["/api/narratives/submit", "/submit"])
def test_sending_it_again_stores_nothing_new(row_counts, owner, path):
    first = submit(path=path, narrative="Ukeketaji unaendelea kijijini")
    again = submit(path=path, narrative="  Ukeketaji unaendelea kijijini ")
    assert (first.status_code, first.json()["status"]) == (201, "created")
    assert (again.status_code, again.json()["status"]) == (200, "existing")
    assert first.json()["narrative_id"] == again.json()["narrative_id"] == ID
    assert first.json()["analysis"] == again.json()["analysis"]
    assert row_counts() == (1, 1, 1, 0)
    created = "SELECT count(*) FROM audit_logs WHERE action = 'narrative_created'"
    assert owner.execute(created).fetchone()[0] == 1


def test_simultaneous_copies_are_stored_once(row_counts):
    with ThreadPoolExecutor(8) as pool:
        codes = sorted(r.status_code for r in pool.map(lambda _: submit(), range(8)))
    assert codes == [200] * 7 + [201]
    assert row_counts() == (1, 1, 1, 0)


def test_withdrawal_always_wins(row_counts):
    submit()
    assert withdraw().status_code == 200
    for changes in ({}, {"narrative": "Another text"}):
        res = submit(**changes)
        assert res.status_code == 410 and "withdrawn" in res.json()["detail"]
    assert row_counts() == (0, 0, 1, 1)


def test_withdrawal_wins_against_uploads_at_the_same_time(row_counts):
    submit()
    with ThreadPoolExecutor(9) as pool:
        uploads = [pool.submit(submit) for _ in range(4)]
        withdrawal = pool.submit(withdraw)
        uploads += [pool.submit(submit) for _ in range(4)]
        assert withdrawal.result().status_code == 200
        assert {u.result().status_code for u in uploads} <= {200, 410}
    assert row_counts() == (0, 0, 1, 1)


def test_an_id_that_is_taken_is_refused_without_details(make_user, row_counts):
    submit()
    assert submit(narrative="Another text").status_code == 409
    other = submit(headers=make_user("field_worker")["headers"])
    assert other.status_code == 409 and "analysis" not in other.json()
    assert row_counts() == (1, 1, 1, 0)


def test_narratives_without_an_id_are_all_stored(row_counts):
    ids = {submit(narrative_id=None).json()["narrative_id"] for _ in range(2)}
    assert len(ids) == 2 and row_counts()[0] == 2
    assert submit(narrative_id="not-an-id").status_code == 422


def test_the_time_of_recording_is_kept(owner):
    recorded = datetime.now(timezone.utc).replace(microsecond=0) - timedelta(days=3)
    submit(recorded_at=recorded.isoformat())
    # The clock of this phone is a year ahead.
    submit(narrative_id=str(uuid.uuid4()), recorded_at=(recorded + timedelta(days=365)).isoformat())
    rows = owner.execute(
        """
        SELECT n.collected_at, e.occurred_at FROM narratives n
        JOIN consent_events e ON e.narrative_id = n.id ORDER BY 1
        """
    ).fetchall()
    assert rows[0] == (recorded, recorded)
    assert max(rows[1]) <= datetime.now(timezone.utc)
    assert submit(recorded_at="2026-12-01T10:00:00").status_code == 422  # no time zone

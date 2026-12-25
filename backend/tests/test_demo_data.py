"""scripts/demo_data.py adds made-up stories to a demo database and deletes exactly those again."""

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import consent_log, database
from app.main import app
from conftest import TEST_DATABASE

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))

import demo_data  # noqa: E402

client = TestClient(app)

REAL_STORY = {
    "narrative": "A story that is not part of the demo data.", "language": "English",
    "age_band": "26–35", "gender": "Female", "sub_county": "Narok North", "source_org": "Test",
    "label": "None", "consent_given": True,
}


def everything_else(owner):
    """The full content of all rows that are not demo data."""
    return {
        table: owner.execute(
            f"SELECT t::text FROM {table} t WHERE ({condition}) IS NOT TRUE ORDER BY 1",
            {"org": demo_data.ORG_ID},
        ).fetchall()
        for table, condition in demo_data.DEMO_ROWS.items()
    }


def demo_counts(owner):
    return {table: demo for table, (demo, _) in demo_data.count_rows(owner).items()}


def log_in_as(key, password):
    session = TestClient(app)
    answer = session.post(
        "/api/auth/login", json={"email": demo_data.USERS[key][0], "password": password}
    )
    assert answer.status_code == 200
    session.headers["Authorization"] = f"Bearer {answer.json()['access_token']}"
    return session


@pytest.fixture
def real_story():
    answer = client.post("/api/narratives/submit", json=REAL_STORY)
    assert answer.status_code == 201
    return answer.json()["narrative_id"]


@pytest.mark.parametrize("name", ["narratives_meta", "kingabinti", "postgres", "demo", "_demo; x", "x_demo_old"])
@pytest.mark.parametrize("command", [["seed"], ["clear"], ["clear", "--dry-run"]])
def test_other_databases_are_refused_before_connecting(name, command, monkeypatch):
    def fail(*args, **kwargs):
        raise AssertionError("connected")

    monkeypatch.setattr(demo_data, "connect_as_owner", fail)
    monkeypatch.setattr(demo_data, "setup_database", fail)
    with pytest.raises(SystemExit, match="Refused"):
        demo_data.main([*command, "--database", name])


def test_seed_twice_adds_nothing_twice(owner):
    demo_data.seed(TEST_DATABASE)
    first = demo_counts(owner)
    assert (first["narratives"], first["narrative_reviews"], first["users"]) == (26, 17, 6)
    assert first["review_answers"] == 17 + 13
    assert first["consent_events"] == 28  # 27 granted, 1 withdrawn
    demo_data.seed(TEST_DATABASE)
    assert demo_counts(owner) == first


def test_the_pages_have_something_to_show():
    password = demo_data.seed(TEST_DATABASE)
    admin, reviewer = log_in_as("admin", password), log_in_as("reviewer", password)

    queue = reviewer.get("/api/reviews/queue").json()
    assert (queue["total"], queue["own"]) == (8, 1)
    # The other reviewer also gets those that wait for a second answer.
    assert log_in_as("reviewer2", password).get("/api/reviews/queue").json()["total"] == 9 + 4
    flagged = admin.get("/api/reviews/queue?state=flagged").json()
    assert flagged["total"] == 3  # twice "Not sure", and one where the reviewers differ

    report = admin.get("/api/narratives/validation-report").json()
    assert all(report["reviews"][state] for state in ("waiting", "verified", "corrected", "flagged"))

    agreement = report["agreement"]
    assert (agreement["stories"], agreement["same_label"], agreement["same_stance"]) == (13, 13, 12)

    with database.transaction() as conn:
        rows = conn.execute(
            "SELECT n.sub_county, n.source_org, c.body, c.language FROM narratives n"
            " JOIN narrative_contents c ON c.narrative_id = n.id"
        ).fetchall()
    assert {r["language"] for r in rows} == {"English", "Swahili", "Maa"}
    assert all(r["body"].startswith("DEMO, ") and "DEMO_SEED" in r["source_org"] for r in rows)

    places = admin.get("/api/narratives/geographic-heatmap").json()["data_points"]
    enough = {p["sub_county"] for p in places if p["enough"]}
    assert enough == {"Narok North", "Kajiado Central"}
    assert sum(p["total"] > 0 for p in places) == 10  # the story of Narok East was withdrawn

    consents = admin.get("/api/ethics/audit-ledger").json()
    assert "withdrawn" in str(consents)


def test_demo_and_other_stories_do_not_see_each_other(real_story):
    before = client.get("/api/narratives/validation-report").json()
    password = demo_data.seed(TEST_DATABASE)
    assert client.get("/api/narratives/validation-report").json() == before
    assert log_in_as("admin", password).get(f"/api/narratives/{real_story}/text").status_code == 404


def test_dry_run_changes_nothing(owner, real_story, capsys):
    demo_data.seed(TEST_DATABASE)
    before = demo_counts(owner), everything_else(owner)
    demo_data.main(["clear", "--dry-run", "--database", TEST_DATABASE])
    assert (demo_counts(owner), everything_else(owner)) == before
    assert f"would delete {sum(before[0].values())} demo rows" in capsys.readouterr().out


def test_clear_deletes_only_demo_rows(owner, real_story, capsys):
    before = everything_else(owner)
    password = demo_data.seed(TEST_DATABASE)
    # What a demo user adds in the app is demo data too.
    field = log_in_as("field", password)
    assert field.post("/api/narratives/submit", json=REAL_STORY).status_code == 201
    expected = demo_counts(owner)
    assert expected["narratives"] == 27 and expected["refresh_tokens"] == 1

    demo_data.main(["clear", "--database", TEST_DATABASE])

    assert f"Deleted {sum(expected.values())} demo rows, 27 of them stories." in capsys.readouterr().out
    assert not any(demo_counts(owner).values())
    assert everything_else(owner) == before
    assert consent_log.check(owner)["status"] == "intact"
    # The log is protected again.
    for table in demo_data.APPEND_ONLY:
        with pytest.raises(Exception, match="append-only"):
            owner.execute(f"DELETE FROM {table}")
    demo_data.seed(TEST_DATABASE)
    assert demo_counts(owner)["narratives"] == 26


@pytest.mark.parametrize("options", [[], ["--dry-run"]])
def test_clear_never_breaks_the_log_of_other_consents(owner, options):
    demo_data.seed(TEST_DATABASE)
    assert client.post("/api/narratives/submit", json=REAL_STORY).status_code == 201
    before = demo_counts(owner), everything_else(owner)
    with pytest.raises(SystemExit, match="nothing was deleted"):
        demo_data.main(["clear", *options, "--database", TEST_DATABASE])
    assert (demo_counts(owner), everything_else(owner)) == before
    assert consent_log.check(owner)["status"] == "intact"


def test_a_failed_clear_deletes_nothing(owner, break_step):
    demo_data.seed(TEST_DATABASE)
    before = demo_counts(owner)
    break_step("DELETE", "users")
    with pytest.raises(SystemExit, match="Failed"):
        demo_data.main(["clear", "--database", TEST_DATABASE])
    assert demo_counts(owner) == before
    with pytest.raises(Exception, match="append-only"):
        owner.execute("DELETE FROM consent_events")


def test_clear_without_a_demo_database(capsys):
    demo_data.main(["clear", "--database", "kb_that_does_not_exist_test"])
    assert "nothing to delete" in capsys.readouterr().out

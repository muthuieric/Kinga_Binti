"""Import from the old files, and the way back, on small made-up files."""

import copy
import json
import sqlite3
import uuid

import psycopg
import pytest
from fastapi.testclient import TestClient

from app import database
from app.main import app
from app.nlp.corpus_generator import SWAHILI_NARRATIVE_TEMPLATES
from conftest import TEST_DATABASE
from scripts import export_to_legacy, migrate_legacy, withdrawals
from scripts.legacy import METADATA_COLUMNS, LegacyData, read_legacy, write_legacy
from test_storage import SUBMISSION

client = TestClient(app)
SAMPLE = SWAHILI_NARRATIVE_TEMPLATES[0]["text"].format(location="Narok East")
TEST_TEXT = sorted(migrate_legacy.TEST_TEXTS)[0]
DATE = "2026-10-12T16:50:21.806945+00:00"


def record(text, stance="Neutral / Descriptive", **meta):
    nid = str(uuid.uuid4())
    metadata = {
        "narrative_id": nid, "age_band": "Over 40", "gender": "Female", "sub_county": "Narok South",
        "source_org": "Tareto Africa Trust", "consent_given": 1,
        "consent_timestamp": DATE, "date_collected": DATE, **meta,
    }
    doc = {
        "narrative": text, "language": "Swahili", "label": "FGM", "prediction_label": "FGM",
        "prediction_score": 0.9832, "confidence_breakdown": {"FGM": 0.9832},
        "detected_markers": [{"term": "tohara", "start_pos": 3, "weight": 0.9}],
        "discourse_stance": stance, "cultural_context_notes": "note",
        "narrative_id": nid, "created_at": DATE,
    }
    return nid, metadata, doc


@pytest.fixture
def old():
    rows = {
        "sample": record(SAMPLE, migrate_legacy.LEGACY_STANCE),
        "test": record(TEST_TEXT, "Challenging / Resisting Practice", age_band="26-35"),
        "test_org": record("Habari za leo", source_org="Test"),
        "unknown": record("  Hadithi ya “kijiji”\nchetu  ", migrate_legacy.LEGACY_STANCE),
        "blank": record("     ", source_org="Test"),
        "no_text": record("removed below"),
        "no_metadata": record(TEST_TEXT),
    }
    data = LegacyData({r[0]: r[1] for r in rows.values()}, {r[0]: r[2] for r in rows.values()})
    ids = {name: r[0] for name, r in rows.items()}
    del data.docs[ids["no_text"]], data.metadata[ids["no_metadata"]]
    return data, ids


def migrate(data, approved=None):
    return migrate_legacy.migrate(data, TEST_DATABASE, approved)


def test_dry_run_reports_and_keeps_nothing(old, row_counts):
    data, ids = old
    report = migrate(data)
    assert row_counts() == (0, 0, 0, 0)
    assert not report["applied"]
    assert report["source"]["distinct_ids"] == 7
    assert {ids[k] for k in ("blank", "no_text", "no_metadata")} == report["excluded"].keys()
    assert report["unverified_ids"] == [ids["unknown"]]
    result = report["result"]
    assert result["counts"] == {
        "narratives": 4, "contents": 4, "granted": 4, "withdrawn": 0, "synthetic": 3, "orphans": 0,
    }
    assert result["origin"] == {"automated_test": 2, "generated_sample": 1, "unverified": 1}
    assert result["stance_source"] == {"legacy_rule": 2, "lexicon_v1": 2}
    assert "kijiji" not in json.dumps(report)


def test_apply_needs_the_approved_data(old, row_counts):
    data, ids = old
    approved = json.loads(json.dumps(migrate(data)))
    changed = copy.deepcopy(data)
    changed.docs[ids["unknown"]]["narrative"] += "!"
    with pytest.raises(SystemExit, match="source"):
        migrate(changed, approved)
    assert row_counts() == (0, 0, 0, 0)

    assert migrate(data, approved)["applied"]
    assert row_counts() == (4, 4, 4, 0)
    shown = client.get("/api/narratives").json()
    assert [(r["narrative_id"], r["discourse_stance"], r["origin"]) for r in shown] == [
        (ids["unknown"], "Needs review", "unverified")
    ]
    with pytest.raises(SystemExit, match="already contains data"):
        migrate(data, approved)


@pytest.mark.parametrize("table", ["narratives", "narrative_contents", "consent_events"])
def test_a_failure_halfway_imports_nothing(old, break_step, row_counts, table):
    approved = json.loads(json.dumps(migrate(old[0])))
    break_step("INSERT", table)
    with pytest.raises(psycopg.Error, match="secret"):
        migrate(old[0], approved)
    assert row_counts() == (0, 0, 0, 0)


def test_any_difference_after_import_is_caught(old, monkeypatch, row_counts):
    real = database.insert_narrative

    def damaged(conn, nid, metadata, doc, **kwargs):
        real(conn, nid, metadata, {**doc, "narrative": doc["narrative"].strip()}, **kwargs)

    monkeypatch.setattr(database, "insert_narrative", damaged)
    with pytest.raises(SystemExit, match="'text'"):
        migrate(old[0])
    assert row_counts() == (0, 0, 0, 0)


@pytest.mark.parametrize(
    "change, message",
    [
        (lambda d, ids: d.metadata[ids["unknown"]].update(consent_given=0), "no consent"),
        (lambda d, ids: d.docs[ids["unknown"]].update(created_at="2026-01-01"), "different dates"),
        (lambda d, ids: d.metadata.pop(ids["unknown"]), "no metadata"),
    ],
)
def test_unexpected_records_stop_the_import(old, row_counts, change, message):
    change(*old)
    with pytest.raises(SystemExit, match=message):
        migrate(old[0])
    assert row_counts() == (0, 0, 0, 0)


@pytest.fixture
def files(old, tmp_path):
    """The old data as files, like the ones in a backup."""
    empty = tmp_path / "empty.db"
    with sqlite3.connect(empty) as conn:
        columns = ", ".join(METADATA_COLUMNS).replace("consent_given", "consent_given INTEGER")
        conn.execute(f"CREATE TABLE narrative_metadata (id INTEGER PRIMARY KEY, {columns})")
    write_legacy(tmp_path / "backup", empty, old[0])
    return tmp_path / "backup"


def test_rollback_keeps_new_records_and_withdrawals(old, files, tmp_path):
    data, ids = old
    migrate(data, json.loads(json.dumps(migrate(data))))
    new = client.post("/api/narratives/submit", json={**SUBMISSION, "label": "Not sure", "narrative": "Simulizi mpya"}).json()
    gone = client.post("/api/narratives/submit", json=SUBMISSION).json()
    for nid in (ids["unknown"], gone["narrative_id"]):
        assert client.post(f"/api/ethics/withdraw-consent/{nid}").status_code == 200

    backup = read_legacy(files / "narratives_meta.db", files / "narratives_docs.json")
    with database.transaction() as conn:
        rebuilt, summary = export_to_legacy.rebuild(conn, backup)
    assert summary["withdrawn_removed"] == 1 and summary["new_added"] == 1
    write_legacy(tmp_path / "out", files / "narratives_meta.db", rebuilt)

    result = read_legacy(tmp_path / "out" / "narratives_meta.db", tmp_path / "out" / "narratives_docs.json")
    assert result.metadata.keys() == (backup.metadata.keys() - {ids["unknown"]}) | {new["narrative_id"]}
    assert result.docs[ids["sample"]] == backup.docs[ids["sample"]]
    assert result.docs[new["narrative_id"]]["narrative"] == "Simulizi mpya"
    assert result.docs[new["narrative_id"]]["label"] == "Not sure"
    for path in (tmp_path / "out").iterdir():
        assert path.stat().st_mode & 0o777 == 0o600
        assert b"kijiji" not in path.read_bytes().replace(SAMPLE.encode(), b"").replace(TEST_TEXT.encode(), b"")
    with pytest.raises(SystemExit, match="already contains"):
        write_legacy(tmp_path / "out", files / "narratives_meta.db", rebuilt)


def test_withdrawals_survive_restoring_an_older_backup(owner, tmp_path, row_counts):
    nid = client.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"]
    client.post("/api/narratives/submit", json=SUBMISSION)
    client.post(f"/api/ethics/withdraw-consent/{nid}")
    assert withdrawals.export(owner, tmp_path / "w.json") == 1

    # Bring the narrative back, as restoring a backup from before the withdrawal would.
    with owner.transaction():
        owner.execute("SET LOCAL session_replication_role = replica")
        owner.execute("DELETE FROM consent_events WHERE event = 'withdrawn'")
        owner.execute(
            "INSERT INTO narratives (id, age_band, gender, sub_county, source_org, origin, org_id)"
            " VALUES (%s, '50+', 'Male', 'Narok East', 'X', 'field',"
            " (SELECT id FROM organizations))", (nid,))
        owner.execute(
            "INSERT INTO narrative_contents SELECT %s, body, language, label, prediction_label,"
            " prediction_score, stance, stance_source, analysis FROM narrative_contents", (nid,))
    assert row_counts() == (2, 2, 2, 0)
    for expected in (1, 0):  # repeating it is harmless
        with owner.transaction():
            assert withdrawals.apply(owner, tmp_path / "w.json") == expected
        assert row_counts() == (1, 1, 2, 1)

"""Paging and filters, spreadsheet-safe exports, and lexicon terms that admins add."""

import csv
import io
import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.nlp.classifier import classifier_engine
from app.routers.lexicon_router import load_added_terms
from test_storage import SUBMISSION

client = TestClient(app)


def submit(**changes):
    res = client.post("/api/narratives/submit", json={**SUBMISSION, **changes})
    assert res.status_code == 201, res.text
    return res.json()["narrative_id"]


def texts(**params):
    res = client.get("/api/narratives", params=params)
    assert res.status_code == 200, res.text
    return [r["narrative"] for r in res.json()]


# --- Narrative list ------------------------------------------------------------------------------


def test_pages_cover_every_narrative_once():
    expected = [f"Simulizi {i}" for i in range(55)][::-1]
    for text in expected[::-1]:
        submit(narrative=text)
    assert texts() == expected[:50]
    assert texts(offset=50) == expected[50:]
    assert texts(limit=2, offset=1) == expected[1:3]
    assert texts(offset=55) == []
    # Aggregates count all of them, not one page.
    stats = client.get("/api/stats").json()
    assert stats["total_narratives"] == 55
    assert stats["signals_by_sub_county"]["Narok North"]["total"] == 55
    assert len(client.get("/api/export").json()) == 55


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 201}, {"offset": -1}, {"search": "a\0b"}])
def test_impossible_pages_are_refused(params):
    assert client.get("/api/narratives", params=params).status_code == 422


def test_filters_run_before_paging():
    submit(narrative="Ukeketaji 100% mbaya", sub_county="Kajiado East")
    maa = submit(narrative="Emuratare_e nkoitoi", language="Maa")
    for _ in range(3):
        submit()
    assert texts(limit=1, language="maa") == ["Emuratare_e nkoitoi"]
    assert texts(limit=1, sub_county="kajiado east") == ["Ukeketaji 100% mbaya"]
    assert texts(limit=1, category="fgm", language="Swahili") == ["Ukeketaji 100% mbaya"]
    assert texts(search="UKEKET") == ["Ukeketaji 100% mbaya"]
    # Wildcards are ordinary characters.
    assert texts(search="100%") == ["Ukeketaji 100% mbaya"]
    assert texts(search="e_e") == ["Emuratare_e nkoitoi"]
    assert texts(search="\\") == []
    assert texts(search="' OR 1=1 --") == []
    for wanted in (maa, f"kb-nar-{maa[:8]}"):
        assert texts(search=wanted) == ["Emuratare_e nkoitoi"]


def test_signals_count_only_what_reviewers_found(make_user):
    reviewer = make_user("reviewer")["headers"]  # nobody may review their own recordings

    def review(narrative_id, label="FGM", stance="harm_reported"):
        body = {"label": label, "stance": stance}
        res = client.post(f"/api/reviews/{narrative_id}", json=body, headers=reviewer)
        assert res.status_code == 200, res.text

    def signals():
        return client.get("/api/stats").json()["signals_by_sub_county"]

    ids = [submit(narrative="Ukeketaji umefanyika") for _ in range(6)]
    submit(sub_county="Kajiado West")
    # The keywords found FGM six times, but nobody has read the stories yet.
    nothing = {"harm": 0, "support": 0, "reviewed": 0, "advocacy": 0, "neutral": 0, "harm_fgm": 0, "harm_child_marriage": 0,
               "enough": False}
    assert signals() == {
        "Narok North": {**nothing, "total": 6, "needs_review": 6},
        "Kajiado West": {**nothing, "total": 1, "needs_review": 1},
    }
    review(ids[0])
    review(ids[1], "Child marriage")
    review(ids[2], "FGM", "opposition_or_advocacy")  # never counted as harm
    review(ids[3], "None", "neutral_or_context")
    review(ids[4], "Not sure", "needs_review")
    expected = {"total": 6, "harm": 2, "support": 0, "reviewed": 4, "advocacy": 1, "neutral": 1, "needs_review": 2,
                "harm_fgm": 1, "harm_child_marriage": 1, "enough": False}
    assert signals()["Narok North"] == expected
    review(ids[5])
    expected.update(harm=3, reviewed=5, harm_fgm=2, needs_review=1, enough=True)
    assert signals()["Narok North"] == expected
    points = client.get("/api/narratives/geographic-heatmap").json()["data_points"]
    here = {p["sub_county"]: p for p in points}
    assert expected.items() <= here["Narok North"].items()
    # Approval alone is no report of harm.
    review(submit(sub_county="Narok East"), "FGM", "supports_practice")
    [east] = [s for place, s in signals().items() if place == "Narok East"]
    assert (east["support"], east["harm"], east["harm_fgm"], east["reviewed"]) == (1, 0, 0, 1)
    assert here["Narok East"]["total"] == 0 and "risk_index" not in here["Narok East"]


# --- Export --------------------------------------------------------------------------------------


@pytest.mark.parametrize("start", ["=", "+", "-", "@", "\t=", " ="])
def test_exported_text_is_never_a_formula(start):
    text = f'x{start}HYPERLINK("http://x","a"),\nend'[1:]
    org = "=1+1"
    submit(narrative=text, source_org=org)
    stored = client.get("/api/export").json()[0]["narrative"]  # JSON keeps the text as it is
    assert stored == text.strip()
    [row] = csv.DictReader(io.StringIO(client.get("/api/export?format=csv&include_text=true").text, newline=""))
    assert row["narrative"] == "'" + stored
    assert row["source_org"] == "'=1+1"
    assert float(row["prediction_score"]) > 0


# --- Lexicon -------------------------------------------------------------------------------------

TERM = {
    "language": "Maa", "category": "fgm", "term": " Enkipoloo ", "meaning": "Transition rite",
    "weight": 0.9,
}


def add(**changes):
    return client.post("/api/lexicon/term", json={**TERM, **changes})


def analyse(text, language="Maa"):
    return classifier_engine.analyze_text(text, language)["prediction_label"]


def test_added_terms_are_used_at_once_and_after_a_restart(owner):
    before = client.get("/api/lexicon").json()["maa"]["total_terms"]
    assert analyse("Etii enkipoloo taata") == "None"
    assert add().json()["status"] == "created"
    assert analyse("Etii enkipoloo taata") == "FGM"
    assert analyse("Etii enkipolooi taata") == "None"  # whole words only

    classifier_engine.use_added_terms([])  # what a restart forgets
    assert analyse("Etii enkipoloo taata") == "None"
    load_added_terms()
    assert analyse("Etii enkipoloo taata") == "FGM"
    lexicon = client.get("/api/lexicon").json()["maa"]
    assert lexicon["total_terms"] == before + 1
    assert lexicon["categories"]["fgm"][-1] == {
        "term": "Enkipoloo", "meaning": "Transition rite", "weight": 0.9
    }


def test_the_app_loads_added_terms_when_it_starts(monkeypatch):
    add()
    classifier_engine.use_added_terms([])
    monkeypatch.setattr("app.main.open_pool", lambda: None)
    monkeypatch.setattr("app.main.close_pool", lambda: None)
    with client:
        assert analyse("Etii enkipoloo taata") == "FGM"


def test_terms_are_added_once_and_logged(owner):
    owner.execute("SELECT setval(pg_get_serial_sequence('lexicon_terms', 'id'), 8)")  # then 9 and 10
    add()
    assert add(term="ENKIPOLOO").json()["status"] == "already_exists"
    assert add(language="English", term="FGM").json()["status"] == "already_exists"  # built in
    assert add(category="child_marriage").json()["status"] == "created"
    assert owner.execute("SELECT count(*) FROM lexicon_terms").fetchone() == (2,)
    logged = owner.execute("SELECT resource_id FROM audit_logs WHERE action = 'lexicon_term_added' ORDER BY id")
    ids = owner.execute("SELECT id::text FROM lexicon_terms ORDER BY lexicon_terms.id").fetchall()
    assert logged.fetchall() == ids


@pytest.mark.parametrize(
    "changes, status",
    [
        ({"language": "French"}, 422), ({"category": "x"}, 400), ({"term": " a "}, 422),
        ({"term": "a\0b"}, 422), ({"weight": 2}, 422),
    ],
)
def test_invalid_terms_are_refused(changes, status, owner):
    assert add(**changes).status_code == status
    assert owner.execute("SELECT count(*) FROM lexicon_terms").fetchone() == (0,)


def test_a_term_that_was_not_saved_is_not_used(break_step):
    break_step("INSERT", "lexicon_terms")
    assert add().status_code == 503
    assert analyse("Etii enkipoloo taata") == "None"


# --- "Not sure" ----------------------------------------------------------------------------------


def test_not_sure_is_stored_as_such_and_never_evaluated(owner):
    submit(label="FGM", narrative="Ukeketaji unaendelea kijijini")
    submit(label="None")
    unsure = submit(label="Not sure", narrative_id=str(uuid.uuid4()))
    labels = {r["narrative_id"]: r["label"] for r in client.get("/api/narratives").json()}
    assert labels[unsure] == "Not sure" and sorted(labels.values()) == ["FGM", "None", "Not sure"]
    assert "Not sure" in client.get("/api/export?format=csv").text

    report = client.get("/api/narratives/validation-report").json()
    assert (report["total_evaluated"], report["confusion_matrix"]["None"]["None"]) == (2, 1)
    assert {name: part["stories"] for name, part in report["by_language"].items()} == {"Swahili": 2}
    assert client.get("/api/narratives/lexicon-evaluation").json()["total_evaluated"] == 2
    items = [{**SUBMISSION, "label": label} for label in ("None", "Not sure")]
    imported = client.post("/api/narratives/batch-import", json={"narratives": items}).json()
    assert (imported["imported_count"], imported["validation_report"]["total_evaluated"]) == (2, 1)

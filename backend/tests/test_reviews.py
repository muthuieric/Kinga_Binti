"""The review queue, reviews, and exports that follow the filters on the screen."""

import csv
import io
import uuid

import pytest
from fastapi.testclient import TestClient

from app import database
from app.agreement import kappa
from app.main import app
from app.routers.narratives import GUESS_FIELDS
from test_storage import SUBMISSION

client = TestClient(app)
recorder = TestClient(app)  # a field worker, because nobody may review their own recordings
FGM_TEXT = "Ukeketaji unaendelea kijijini"


@pytest.fixture(autouse=True)
def log_in_recorder(log_in, make_user):
    recorder.headers["Authorization"] = make_user("field_worker")["headers"]["Authorization"]


def as_user(user):
    return TestClient(app, headers=user["headers"])


def submit(who=recorder, **changes):
    res = who.post("/api/narratives/submit", json={**SUBMISSION, "narrative": FGM_TEXT, **changes})
    assert res.status_code == 201, res.text
    return res.json()["narrative_id"]


def review(narrative_id, who=client, **changes):
    body = {"label": "FGM", "stance": "harm_reported", **changes}
    return who.post(f"/api/reviews/{narrative_id}", json=body)


def queue(who=client, **params):
    res = who.get("/api/reviews/queue", params=params)
    assert res.status_code == 200, res.text
    return res.json()


def ids(result):
    return [item["narrative_id"] for item in result["items"]]


@pytest.fixture
def other_org(owner):
    owner.execute("INSERT INTO organizations (name, slug) VALUES ('Reviews', 'reviews')")
    return "reviews"


# --- Queue ---------------------------------------------------------------------------------------


def test_the_queue_is_oldest_first_and_gives_nothing_away():
    stories = [submit(narrative=f"{FGM_TEXT} {i}") for i in range(3)]
    result = queue(limit=2)
    assert (result["total"], ids(result)) == (3, stories[:2])
    assert ids(queue(limit=2, offset=2)) == stories[2:]
    assert set(result["items"][0]) == {
        "narrative_id", "narrative", "language", "sub_county", "date_collected", "is_synthetic",
        "notes", "version",
    }
    assert review(stories[0]).status_code == 200
    assert ids(queue()) == stories[1:]


def test_samples_are_in_the_queue_only_on_request():
    client.post("/api/narratives/seed-corpus?count=5")
    story = submit()
    assert ids(queue()) == [story]
    result = queue(include_synthetic=True)
    assert result["total"] == 6 and sum(i["is_synthetic"] for i in result["items"]) == 5


def test_reviews_stay_within_the_organization(make_user, other_org):
    story = submit()
    stranger = as_user(make_user("reviewer", org=other_org))
    assert queue(stranger) == {"total": 0, "own": 0, "items": []}
    assert review(story, stranger).status_code == 404
    assert review(uuid.uuid4()).status_code == 404
    assert queue()["total"] == 1


@pytest.mark.parametrize(
    "role, allowed", [("field_worker", False), ("reviewer", True), ("coordinator", True)]
)
def test_who_may_review(make_user, role, allowed):
    story, who = submit(), as_user(make_user(role))
    expected = 200 if allowed else 403
    assert who.get("/api/reviews/queue").status_code == expected
    assert review(story, who).status_code == expected


@pytest.mark.parametrize("role", ["reviewer", "coordinator", "admin"])
def test_nobody_reviews_their_own_recordings(make_user, owner, role):
    who, colleague = as_user(make_user(role)), as_user(make_user("reviewer"))
    mine, other = submit(who), submit()
    result = queue(who)
    assert (result["total"], result["own"], ids(result)) == (1, 1, [other])
    refused = review(mine, who)
    assert refused.status_code == 403 and "yourself" in refused.json()["detail"]
    assert "FGM" not in refused.text
    assert owner.execute("SELECT count(*) FROM narrative_reviews").fetchone() == (0,)

    # A colleague can, and the answer cannot be changed by whoever recorded it.
    assert (queue(colleague)["total"], queue(colleague)["own"]) == (2, 0)
    assert review(mine, colleague, label="Not sure", stance="needs_review").status_code == 200
    # For a reviewer it looks unanswered until there are two answers.
    states = {state: queue(who, state=state) for state in ("waiting", "flagged")}
    assert {state: (r["total"], r["own"]) for state, r in states.items()} == (
        {"waiting": (1, 1), "flagged": (0, 0)} if role == "reviewer"
        else {"waiting": (1, 0), "flagged": (0, 1)}
    )
    assert review(mine, who, version=1).status_code == 403


def test_stories_of_unknown_origin_can_be_reviewed(owner):
    """Imported from the old files, without a user who recorded them."""
    story = submit()
    owner.execute("UPDATE narratives SET created_by_user_id = NULL")
    assert ids(queue()) == [story]
    assert review(story).status_code == 200


# --- Reviews -------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "label, stance, status, agrees",
    [
        ("FGM", "harm_reported", "verified", True),
        ("FGM", "opposition_or_advocacy", "verified", True),
        ("FGM", "supports_practice", "verified", True),
        ("Other", "neutral_or_context", "corrected", False),
        ("Not sure", "harm_reported", "flagged", None),
        ("FGM", "needs_review", "flagged", True),
    ],
)
def test_the_guess_is_shown_with_the_saved_review(label, stance, status, agrees):
    story = submit(label="None")
    saved = review(story, label=label, stance=stance, notes="  ").json()
    guess = saved.pop("model_guess_snapshot")
    assert guess["label"] == "FGM" and set(guess) == {"label", "score", "stance"}
    assert saved == {
        "narrative_id": story, "label": label, "stance": stance, "notes": None, "status": status,
        "version": 1, "recorded_label": "None", "agrees": agrees, "colleague_agrees": None,
    }
    [listed] = client.get("/api/narratives").json()
    assert [listed[k] for k in ("review_status", "review_label", "review_stance")] == [
        status, label, stance,
    ]


def test_reviewers_get_a_guess_only_after_the_review(make_user):
    who = {role: as_user(make_user(role)) for role in ("reviewer", "coordinator", "admin")}
    reviewer = who["reviewer"]
    story, other = submit(), submit(narrative=f"{FGM_TEXT} tena")

    def guesses(client, **params):
        """What the Stories page gets, and with a limit the Overview."""
        rows = client.get("/api/narratives", params=params).json()
        return {r["narrative_id"]: [r[k] for k in GUESS_FIELDS] for r in rows}

    def counted(client):
        stats = client.get("/api/stats").json()
        return sum(stats["by_category"].values()), sum(stats["by_stance"].values())

    hidden = [None] * len(GUESS_FIELDS)
    for params in ({}, {"limit": 5}, {"review_status": "waiting"}, {"search": "Ukeketaji"}):
        assert guesses(reviewer, **params) == {story: hidden, other: hidden}, params
    # Neither what a filter finds nor the totals may give it away.
    assert guesses(reviewer, category="FGM") == guesses(reviewer, category="None") == {}
    assert counted(reviewer) == (0, 0)
    assert reviewer.get("/api/stats").json()["by_review"] == {"waiting": 2}
    for role in ("coordinator", "admin"):
        seen = guesses(who[role])
        assert seen[story][0] == seen[other][0] == "FGM" and None not in seen[story] + seen[other]
        assert guesses(who[role], category="FGM") == seen and counted(who[role]) == (2, 2)

    assert review(story, reviewer, label="Other").status_code == 200
    everything = guesses(who["admin"])
    assert guesses(reviewer) == guesses(reviewer, limit=5) == {story: everything[story], other: hidden}
    assert guesses(reviewer, category="FGM") == {story: everything[story]}
    assert counted(reviewer) == (1, 1)


def test_reviewers_see_the_recorded_label_only_after_the_review(make_user):
    reviewer = as_user(make_user("reviewer"))
    story, other = submit(label="Child marriage"), submit(label="Other")

    def labels(who, **params):
        rows = who.get("/api/narratives", params=params).json()
        return {r["narrative_id"]: r["label"] for r in rows}

    assert labels(reviewer) == labels(reviewer, review_status="waiting") == {story: None, other: None}
    # What a filter finds may not give it away either.
    assert labels(reviewer, label="Child marriage") == labels(reviewer, label="Other") == {}
    everything = {story: "Child marriage", other: "Other"}
    for who in (recorder, client, as_user(make_user("coordinator"))):
        assert labels(who) == everything
    assert labels(client, label="Other") == {other: "Other"}

    assert review(story, reviewer).json()["recorded_label"] == "Child marriage"
    assert labels(reviewer) == {story: "Child marriage", other: None}
    assert labels(reviewer, label="FGM") == {story: "Child marriage"}  # by the reviewer's answer


def test_recording_a_story_gives_a_reviewer_no_guess(make_user):
    body = {**SUBMISSION, "narrative": FGM_TEXT, "narrative_id": str(uuid.uuid4())}
    reviewer = as_user(make_user("reviewer"))
    replies = [reviewer.post("/api/narratives/submit", json=body).json() for _ in range(2)]
    assert [(r["status"], r["analysis"]) for r in replies] == [("created", None), ("existing", None)]


def test_nobody_overwrites_a_review_they_have_not_seen(make_user, owner):
    story = submit()
    first, second = as_user(make_user("coordinator")), as_user(make_user("coordinator"))
    assert review(story, first).json()["version"] == 1
    assert review(story, first).json()["version"] == 1  # the same again, after a lost answer
    assert review(story, second).status_code == 409  # even with the same content
    assert review(story, first, label="Other").status_code == 409
    changed = review(story, second, label="Other", version=1).json()
    assert (changed["version"], changed["status"]) == (2, "corrected")
    assert review(story, second, version=5).status_code == 409
    log = owner.execute(
        "SELECT action, resource_id, details FROM audit_logs WHERE action LIKE 'review%' ORDER BY id"
    ).fetchall()
    assert log == [
        ("review_created", story, {"status": "verified", "version": 1}),
        ("review_changed", story, {"status": "corrected", "version": 2}),
    ]


# --- Two independent answers ---------------------------------------------------------------------


@pytest.fixture
def reviewers(make_user):
    return [as_user(make_user("reviewer")) for _ in range(3)]


def answers(owner):
    return owner.execute(
        "SELECT position, label, stance FROM review_answers ORDER BY narrative_id, position"
    ).fetchall()


def agreement():
    return client.get("/api/narratives/validation-report").json()["agreement"]


def test_the_second_reviewer_cannot_tell_that_there_is_an_answer(reviewers):
    first, second, _ = reviewers
    story, other = submit(label="Child marriage"), submit(narrative=f"{FGM_TEXT} tena")

    def seen(who):
        """Everything that a reviewer can ask for about single stories."""
        return (
            queue(who), queue(who, state="flagged"), who.get("/api/narratives").json(),
            who.get("/api/stats").json()["by_review"],
            [[r["narrative_id"] for r in who.get("/api/narratives", params=p).json()] for p in (
                {"review_status": "waiting"}, {"review_status": "flagged"}, {"review_status": "corrected"},
                {"category": "FGM"}, {"label": "Not sure"}, {"label": "Child marriage"})],
            who.post("/api/jobs/classify", json={"narrative_id": story}).status_code,
        )

    before = seen(second)
    review(other, first, label="Other", stance="neutral_or_context")
    review(other, second, label="Other", stance="neutral_or_context")
    before = seen(second)
    assert before[-1] == 409
    review(story, first, label="Not sure", stance="needs_review", notes="Two dialects")
    assert seen(second) == before
    assert queue(first)["total"] == 0 and ids(queue(first, state="flagged")) == [story]
    # Coordinators see everything, and are not asked for a second answer.
    assert queue()["total"] == 0 and ids(queue(state="flagged")) == [story]


def test_two_equal_answers_settle_a_story(reviewers, owner):
    first, second, third = reviewers
    story = submit()
    assert review(story, first).json()["colleague_agrees"] is None
    saved = review(story, second).json()
    assert (saved["colleague_agrees"], saved["status"], saved["version"]) == (True, "verified", 2)
    assert review(story, second).json() == saved  # again, after a lost answer
    assert review(story, second, label="Other").status_code == 409
    assert review(story, third).status_code == 409
    assert queue(third)["total"] == 0
    assert answers(owner) == [(1, "FGM", "harm_reported"), (2, "FGM", "harm_reported")]
    assert agreement() == {
        "stories": 1, "same_label": 1, "same_stance": 1, "label_kappa": None, "stance_kappa": None,
    }


@pytest.mark.parametrize("change", [{"label": "Other"}, {"stance": "supports_practice"}])
def test_different_answers_are_for_somebody_else_to_decide(reviewers, owner, change):
    first, second, third = reviewers
    story = submit()
    review(story, first, notes="Mine")
    saved = review(story, second, notes="Yours", **change).json()
    assert (saved["colleague_agrees"], saved["status"], saved["version"]) == (False, "flagged", 2)
    assert {**saved, **change} == saved  # the reviewer's own answer, not what counts now
    [signals] = client.get("/api/stats").json()["signals_by_sub_county"].values()
    assert (signals["harm"], signals["needs_review"]) == (("label" in change) * 1, ("stance" in change) * 1)

    for who in (first, second):
        assert queue(who, state="flagged")["total"] == 0
        refused = review(story, who, version=2)
        assert refused.status_code == 403 and "someone else" in refused.json()["detail"]
    [item] = queue(third, state="flagged")["items"]
    assert (item["version"], item["notes"]) == (2, "Mine / Yours")
    decided = review(story, third, version=2).json()
    assert (decided["status"], decided["version"], decided["colleague_agrees"]) == ("verified", 3, None)
    # What was answered at first stays, for measuring the agreement.
    assert len(answers(owner)) == 2
    counted = agreement()
    assert counted["same_label"] == ("label" not in change)
    assert counted["same_stance"] == ("stance" not in change)


def test_a_change_after_seeing_the_guess_is_not_an_independent_answer(reviewers, owner):
    first, second, _ = reviewers
    story = submit()
    review(story, first, label="Other")
    review(story, first, version=1)
    assert review(story, second).json()["status"] == "verified"
    assert answers(owner) == [(1, "Other", "harm_reported"), (2, "FGM", "harm_reported")]
    assert agreement()["same_label"] == 0


def test_a_decision_by_a_coordinator_stays(reviewers):
    first, second, _ = reviewers
    story = submit()
    review(story, first, label="Not sure", stance="needs_review")
    assert review(story, label="Other", version=1).status_code == 200
    saved = review(story, second).json()
    assert (saved["label"], saved["status"], saved["version"]) == ("FGM", "corrected", 2)
    assert client.get("/api/narratives").json()[0]["review_label"] == "Other"
    assert agreement()["stories"] == 1


def test_stories_reviewed_by_a_coordinator_first_get_no_second_answer(reviewers, owner):
    story = submit()
    review(story)
    assert queue(reviewers[0])["total"] == 0 and answers(owner) == []
    assert review(story, reviewers[0]).status_code == 409


def test_a_reviewer_is_not_second_to_their_own_recording(reviewers):
    first, second, _ = reviewers
    story = submit(second)
    review(story, first)
    assert (queue(second)["total"], queue(second)["own"]) == (0, 1)
    assert review(story, second).status_code == 403


def test_long_notes_of_both_reviewers_still_fit(reviewers, owner):
    story = submit()
    for who in reviewers[:2]:
        assert review(story, who, notes="x" * 500).status_code == 200
    assert owner.execute("SELECT char_length(notes) FROM narrative_reviews").fetchone() == (500,)


def test_independent_answers_cannot_be_changed_but_go_with_the_story(reviewers, owner):
    story = submit()
    review(story, reviewers[0])
    for change in ("UPDATE review_answers SET label = 'Other'", "DELETE FROM review_answers"):
        with pytest.raises(database.StorageError):
            with database.transaction() as conn:
                conn.execute(change)
    client.post(f"/api/ethics/withdraw-consent/{story}")
    assert answers(owner) == []


def test_agreement_beyond_chance():
    assert kappa([]) is None
    assert kappa([("a", "a"), ("a", "a")]) is None
    assert kappa([("a", "a"), ("b", "b")]) == 1
    assert kappa([("a", "b"), ("b", "a")]) == -1
    # A textbook example: 20 and 15 times the same, 5 and 10 times different.
    pairs = [("y", "y")] * 20 + [("y", "n")] * 5 + [("n", "y")] * 10 + [("n", "n")] * 15
    assert kappa(pairs) == 0.4


def test_flagged_stories_can_get_a_second_look():
    story = submit()
    review(story, label="Not sure", stance="needs_review", notes="Two dialects")
    assert queue()["total"] == 0
    [item] = queue(state="flagged")["items"]
    assert (item["narrative_id"], item["version"], item["notes"]) == (story, 1, "Two dialects")
    review(story, version=1)
    assert queue(state="flagged")["total"] == 0


@pytest.mark.parametrize(
    "changes",
    [{"label": "Harm"}, {"stance": "danger"}, {"notes": "x" * 501}, {"notes": "a\0"}, {"version": -1}],
)
def test_invalid_reviews_are_refused(changes):
    assert review(submit(), **changes).status_code == 422
    assert queue()["total"] == 1


def test_a_withdrawal_deletes_the_review_too(owner):
    story = submit()
    review(story, notes="Private note")
    assert client.post(f"/api/ethics/withdraw-consent/{story}").status_code == 200
    assert owner.execute("SELECT count(*) FROM narrative_reviews").fetchone() == (0,)
    assert review(story, version=1).status_code == 404


def test_reviews_and_their_log_never_hold_what_was_said(owner):
    story = submit()
    review(story, notes="Private note")
    queue()
    for table in ("audit_logs", "narrative_reviews"):
        assert FGM_TEXT not in str(owner.execute(f"SELECT * FROM {table}").fetchall())
    assert "Private note" not in str(owner.execute("SELECT * FROM audit_logs").fetchall())


def test_a_review_that_cannot_be_logged_is_not_saved(break_step, owner):
    story = submit()
    break_step("INSERT", "audit_logs")
    assert review(story).status_code == 503
    assert owner.execute("SELECT count(*) FROM narrative_reviews").fetchone() == (0,)


def test_accuracy_uses_the_label_of_the_reviewer():
    def report():
        r = client.get("/api/narratives/validation-report").json()
        return r["total_evaluated"], r["accuracy"], r["reviewed"], r["reviews"]

    wrong, unsure = submit(label="None"), submit(label="FGM")
    counts = {"waiting": 2, "verified": 0, "corrected": 0, "flagged": 0}
    assert report() == (2, 0.5, 0, counts)
    review(wrong)
    review(unsure, label="Not sure")
    assert report() == (1, 1.0, 1, {**counts, "waiting": 0, "verified": 1, "flagged": 1})
    assert client.get("/api/narratives/lexicon-evaluation").json()["total_evaluated"] == 1
    assert client.get("/api/stats").json()["by_review"] == {"verified": 1, "flagged": 1}


# --- Filters and exports ---------------------------------------------------------------------------


def test_the_export_has_exactly_what_the_filters_show():
    submit(recorded_at="2026-03-01T20:59:00Z")  # still 1 March in Kenya
    second = submit(
        recorded_at="2026-03-01T21:00:00Z", language="English", sub_county="Kajiado West",
        label="Other", narrative="A meeting about water",
    )
    client.post("/api/narratives/seed-corpus?count=5")
    review(second, label="None", stance="neutral_or_context")
    for filters, expected in (
        ({}, 2), ({"include_synthetic": True}, 7),
        ({"date_from": "2026-03-02"}, 1), ({"date_to": "2026-03-01"}, 1),
        ({"date_from": "2026-03-01", "date_to": "2026-03-02"}, 2),
        ({"language": "English"}, 1), ({"sub_county": "Kajiado West"}, 1), ({"category": "FGM"}, 1),
        ({"label": "None"}, 1 + (SUBMISSION["label"] == "None")), ({"label": "Other"}, 0),
        ({"review_status": "waiting"}, 1), ({"review_status": "verified"}, 1),
        ({"search": "water"}, 1), ({"search": "water", "language": "Maa"}, 0),
    ):
        listed = client.get("/api/narratives", params=filters).json()
        assert len(listed) == expected, filters
        assert client.get("/api/export/count", params=filters).json() == {"count": expected}
        exported = client.get("/api/export", params=filters)
        assert exported.json() == listed and exported.headers["x-record-count"] == str(expected)
        rows = list(csv.DictReader(io.StringIO(
            client.get("/api/export", params={**filters, "format": "csv"}).text, newline="")))
        assert [r["narrative_id"] for r in rows] == [r["narrative_id"] for r in listed]


@pytest.mark.parametrize("filters", [{"date_from": "soon"}, {"review_status": "x"}, {"label": "x"}])
def test_a_wrong_filter_never_exports_everything(filters):
    submit()
    for path in ("/api/narratives", "/api/export", "/api/export/count", "/export"):
        assert client.get(path, params=filters).status_code == 422, path


def test_csv_has_the_text_only_on_request():
    submit()
    plain = client.get("/api/export?format=csv").text
    assert "narrative_id" in plain and "review_status" in plain
    assert "narrative," not in plain.replace("\r\n", ",") and "keketaji" not in plain
    assert FGM_TEXT in client.get("/api/export?format=csv&include_text=true").text


def test_exports_are_logged_without_the_search(owner):
    submit()
    client.get("/api/export", params={"search": "Ukeketaji", "language": "Swahili", "format": "csv"})
    client.get("/api/export")
    log = owner.execute(
        "SELECT details FROM audit_logs WHERE action = 'narratives_exported' ORDER BY id"
    ).fetchall()
    base = {"includes_synthetic": False}
    assert [r[0] for r in log] == [
        {**base, "format": "csv", "includes_text": False,
         "count": 1 if SUBMISSION["language"] == "Swahili" else 0,
         "filters": {"language": "Swahili", "search": True}},
        {**base, "format": "json", "count": 1, "includes_text": True, "filters": {}},
    ]


def test_field_workers_learn_nothing_from_reviews(make_user):
    worker = as_user(make_user("field_worker"))
    review(submit(worker))
    [mine] = worker.get("/api/narratives").json()
    assert [mine[k] for k in ("review_status", "review_label", "review_stance")] == [None] * 3
    assert worker.get("/api/stats").json()["by_review"] == {}
    for filters in ({"review_status": "corrected"}, {"label": "FGM"}):
        assert worker.get("/api/narratives", params=filters).status_code == 403
    assert worker.get("/api/export/count").status_code == 403


def test_the_app_role_cannot_delete_reviews():
    with pytest.raises(database.StorageError):
        with database.transaction() as conn:
            conn.execute("DELETE FROM narrative_reviews")

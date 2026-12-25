"""The job queue: who may use it, retries, crashed workers and what is left behind. No model runs."""

import logging
import os
import signal
import subprocess
import sys
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import jobs, worker
from app.config import settings
from app.main import app
from app.nlp import translator as translator_module
from app.routers import transcribe
from test_storage import SUBMISSION

client = TestClient(app)
SECRET = "the secret story"


@pytest.fixture(autouse=True)
def translator(monkeypatch):
    """Stands in for the model. Set `.error` to make it fail."""

    class Fake:
        _loaded = True
        error = None

        def translate(self, text, target, _max, _source):
            if self.error:
                raise self.error
            return {"translated_text": text.upper(), "target_language": target.title()}

        def translate_batch(self, texts, target, source):
            return [self.translate(t, target, None, source) for t in texts]

    fake = Fake()
    monkeypatch.setattr(translator_module, "_translator_instance", fake)
    monkeypatch.setattr(settings, "TRANSLATOR_ENABLED", True)
    monkeypatch.setattr(translator_module.importlib.util, "find_spec", lambda name: object())
    return fake


def start(path="translate", headers=None, **body):
    res = client.post(f"/api/jobs/{path}", json=body or {"text": SECRET}, headers=headers)
    assert res.status_code == 202, res.text
    assert res.json()["status"] == "queued"
    return res.json()["id"]


def read(job_id, **kwargs):
    res = client.get(f"/api/jobs/{job_id}", **kwargs)
    assert res.status_code == 200, res.text
    return res.json()


def work():
    return worker.Worker().run_once()


@pytest.fixture
def row(owner):
    def get(job_id, columns):
        return owner.execute(f"SELECT {columns} FROM jobs WHERE id = %s", (job_id,)).fetchone()

    return get


@pytest.fixture
def make_due(owner):
    return lambda: owner.execute("UPDATE jobs SET run_after = now() WHERE status = 'queued'")


@pytest.fixture
def silence(owner):
    """As if the worker had stopped renewing its job a while ago."""
    return lambda: owner.execute("UPDATE jobs SET updated_at = now() - interval '1 hour'")


def test_a_translation_is_queued_and_done(row):
    job_id = start()
    waiting = read(job_id)
    assert (waiting["status"], waiting["result"], waiting["finished_at"]) == ("queued", None, None)
    assert work() and not work()
    done = read(job_id)
    assert (done["status"], done["attempts"], done["error_message"]) == ("completed", 1, None)
    assert done["result"]["translated_text"] == SECRET.upper()
    assert done["result"]["review_recommended"] is True
    assert done["started_at"] <= done["finished_at"]
    assert row(job_id, "payload_json, payload_file") == (None, None)


def test_a_batch_translation():
    job_id = start("translate/batch", texts=["a", "b"], target_language="swahili")
    work()
    result = read(job_id)["result"]
    assert result["count"] == 2
    assert [r["translated_text"] for r in result["results"]] == ["A", "B"]


def upload(data=b"audio", language="swahili"):
    return client.post(
        "/api/jobs/transcribe", files={"audio": ("a.webm", data)}, data={"language": language}
    )


def test_a_transcription_deletes_the_recording(monkeypatch, row):
    monkeypatch.setattr(transcribe, "_transcribe_sync", lambda audio, lang: f"{audio.decode()} {lang}")
    job_id = upload().json()["id"]
    assert row(job_id, "payload_file")[0] == b"audio"
    work()
    assert read(job_id)["result"]["transcript"] == "audio sw"
    assert row(job_id, "payload_file")[0] is None


def test_unusable_recordings_are_refused_without_a_retry(row):
    assert upload(b"").status_code == 400
    assert upload(language="x\0").status_code == 422
    job_id = upload(b"not audio").json()["id"]
    work()
    job = read(job_id)
    assert (job["status"], job["attempts"]) == ("failed", 1)
    assert "could not be read" in job["error_message"]
    assert row(job_id, "payload_file")[0] is None


def test_classification_reads_the_stored_text_and_changes_nothing(owner, row):
    narrative_id = client.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"]
    before = owner.execute("SELECT * FROM narrative_contents").fetchall()
    owner.execute(
        "INSERT INTO lexicon_terms (language, category, term, meaning, weight)"
        " VALUES ('swahili', 'fgm', %s, 'new term', 1)", (SUBMISSION["narrative"].split()[0],)
    )
    job_id = start("classify", narrative_id=narrative_id)
    assert "narrative" not in row(job_id, "payload_json")[0]  # the ID only, not the text
    work()
    markers = read(job_id)["result"]["analysis"]["detected_markers"]
    assert "new term" in [m["meaning"] for m in markers]
    assert owner.execute("SELECT * FROM narrative_contents").fetchall() == before


def test_classification_respects_withdrawal_and_ownership(make_user, owner):
    narrative_id = client.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"]
    owner.execute("INSERT INTO organizations (name, slug) VALUES ('Other', 'other')")
    body = {"narrative_id": narrative_id}
    for user, expected in ((make_user("reviewer", org="other"), 404), (make_user("field_worker"), 403)):
        res = client.post("/api/jobs/classify", json=body, headers=user["headers"])
        assert res.status_code == expected
    job_id = start("classify", narrative_id=narrative_id)
    assert client.post(f"/api/ethics/withdraw-consent/{narrative_id}").status_code == 200
    work()
    assert (read(job_id)["status"], read(job_id)["result"]) == ("failed", None)


def test_reviewers_cannot_analyse_a_story_before_its_review(make_user, owner):
    narrative_id = client.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"]
    body = {"narrative_id": narrative_id}
    reviewer = make_user("reviewer")

    def ask(user):
        return client.post("/api/jobs/classify", json=body, headers=user["headers"])

    def result(job, user):
        return client.get(f"/api/jobs/{job.json()['id']}", headers=user["headers"])

    refused = ask(reviewer)
    assert refused.status_code == 409 and "Review this story first" in refused.json()["detail"]
    counts = "SELECT (SELECT count(*) FROM jobs), count(*) FROM audit_logs WHERE action = 'narrative_analysed'"
    assert owner.execute(counts).fetchone() == (0, 0)

    # A coordinator still may, but not read the result after becoming a reviewer or field worker.
    former = make_user("coordinator")
    job = ask(former)
    assert job.status_code == 202
    work()
    assert result(job, former).json()["result"]["analysis"]["prediction_label"]
    for role, expected in (("reviewer", 409), ("field_worker", 404)):
        owner.execute("UPDATE users SET role = %s WHERE id = %s", (role, former["id"]))
        res = result(job, former)
        assert res.status_code == expected and "prediction_label" not in res.text

    # A job that was already waiting for the worker is refused there.
    owner.execute(
        "INSERT INTO jobs (job_type, payload_json, org_id, created_by_user_id)"
        " VALUES ('classify', jsonb_build_object('narrative_id', %s::text, 'role', 'reviewer'), %s, %s)",
        (narrative_id, reviewer["org_id"], reviewer["id"]),
    )
    work()
    assert owner.execute(
        "SELECT status, result_json FROM jobs WHERE created_by_user_id = %s", (reviewer["id"],)
    ).fetchone() == ("failed", None)

    review = {"label": "FGM", "stance": "harm_reported"}
    assert client.post(
        f"/api/reviews/{narrative_id}", json=review, headers=reviewer["headers"]
    ).status_code == 200
    job = ask(reviewer)
    work()
    assert result(job, reviewer).json()["result"]["analysis"]["prediction_label"]


def test_only_the_creator_can_read_a_job(make_user):
    job_id = start()
    for role in ("admin", "field_worker"):
        res = client.get(f"/api/jobs/{job_id}", headers=make_user(role)["headers"])
        assert res.status_code == 404
    assert client.get(f"/api/jobs/{uuid.uuid4()}").status_code == 404


def test_failures_are_retried_later_and_later(translator, row, make_due, caplog):
    caplog.set_level(logging.INFO)
    translator.error = OSError(SECRET)
    job_id = start()
    for attempt, delay in ((1, 10), (2, 20)):
        work()
        job = read(job_id)
        assert (job["status"], job["attempts"]) == ("queued", attempt)
        assert row(job_id, "extract(epoch FROM run_after - updated_at)::int")[0] == delay
        assert not work()  # not due yet
        make_due()
    work()
    job = read(job_id)
    assert (job["status"], job["attempts"]) == ("failed", 3)
    assert row(job_id, "payload_json")[0] is None
    assert SECRET not in job["error_message"] and SECRET not in caplog.text
    make_due()
    assert not work()


def test_a_retry_can_succeed(translator, make_due):
    translator.error = OSError()
    job_id = start()
    work()
    translator.error = None
    make_due()
    work()
    assert (read(job_id)["status"], read(job_id)["error_message"]) == ("completed", None)


def test_a_missing_package_is_not_retried(translator):
    translator.error = ImportError(name="torch")
    job_id = start()
    work()
    assert (read(job_id)["status"], read(job_id)["attempts"]) == ("failed", 1)


def test_simultaneous_workers_never_share_a_job(make_user):
    for _ in range(4):
        headers = make_user()["headers"]
        for _ in range(jobs.MAX_WAITING_PER_USER):
            start(headers=headers)
    with ThreadPoolExecutor(8) as pool:
        claimed = [j["id"] for j in pool.map(lambda _: jobs.claim_job(), range(30)) if j]
    while job := jobs.claim_job():  # SKIP LOCKED may leave some for the next round
        claimed.append(job["id"])
    assert len(claimed) == len(set(claimed)) == 20


def test_the_job_of_a_dead_worker_is_taken_over(silence):
    job_id = start()
    dead = jobs.claim_job()
    assert jobs.claim_job() is None
    silence()
    assert work()
    assert read(job_id)["attempts"] == 2
    # The first worker comes back too late: its result does not replace the new one.
    assert not jobs.renew(dead)
    assert not jobs.complete(dead, {"translated_text": "late"})
    assert not jobs.fail(dead, "late", retry=False)
    assert read(job_id)["result"]["translated_text"] == SECRET.upper()


def test_a_job_that_kills_every_worker_ends(silence, row):
    job_id = start()
    for _ in range(3):
        assert jobs.claim_job()
        silence()
    assert jobs.claim_job() is None
    jobs.clean_up()
    assert read(job_id)["status"] == "failed"
    assert row(job_id, "payload_json")[0] is None


def test_old_jobs_are_deleted(owner):
    finished, waiting, recent = start(), start(), start()
    work()
    owner.execute(
        "UPDATE jobs SET finished_at = now() - interval '61 minutes' WHERE id = %s", (finished,)
    )
    owner.execute("UPDATE jobs SET created_at = now() - interval '25 hours' WHERE id = %s", (waiting,))
    jobs.clean_up()
    assert [str(r[0]) for r in owner.execute("SELECT id FROM jobs")] == [recent]


def test_one_user_cannot_fill_the_queue(make_user):
    with ThreadPoolExecutor(10) as pool:
        codes = [
            r.status_code
            for r in pool.map(lambda _: client.post("/api/jobs/translate", json={"text": "x"}), range(10))
        ]
    assert sorted(codes) == [202] * 5 + [429] * 5
    start(headers=make_user()["headers"])


def test_a_switched_off_translator_is_reported_at_once(monkeypatch):
    monkeypatch.setattr(settings, "TRANSLATOR_ENABLED", False)
    res = client.post("/api/jobs/translate", json={"text": "x"})
    assert res.status_code == 503 and "disabled" in res.json()["detail"]


def test_a_long_job_is_renewed(translator, monkeypatch):
    renewed = threading.Event()
    monkeypatch.setattr(worker, "RENEW_SECONDS", 0.01)
    monkeypatch.setattr(jobs, "renew", lambda job: renewed.set() or True)
    monkeypatch.setattr(translator, "translate", lambda *_: {"in_time": renewed.wait(5)}, raising=False)
    job_id = start()
    work()
    assert read(job_id)["result"]["in_time"] is True


def test_stop_lets_the_current_job_finish(translator, monkeypatch):
    w = worker.Worker()

    def translate(*_):
        w.stop()
        return {"translated_text": "done"}

    monkeypatch.setattr(translator, "translate", translate, raising=False)
    first, second = start(), start()
    w.run()
    assert (read(first)["status"], read(second)["status"]) == ("completed", "queued")


@pytest.mark.parametrize("minutes, unloaded", [(0.001, 1), (0, 0)])
def test_models_are_unloaded_once_after_a_while_without_jobs(monkeypatch, minutes, unloaded):
    monkeypatch.setattr(settings, "MODEL_IDLE_MINUTES", minutes)
    monkeypatch.setattr(worker, "_free_memory_gb", lambda: 8)  # else a busy computer unloads them too
    monkeypatch.setattr(worker, "POLL_SECONDS", 0.01)
    calls = []
    monkeypatch.setattr(worker, "unload_models", lambda: calls.append(1))
    job_id = start()
    w = worker.Worker()
    threading.Timer(0.6, w.stop).start()
    w.run()
    assert read(job_id)["status"] == "completed" and len(calls) == unloaded


def test_unloading_lets_go_of_both_models(monkeypatch):
    monkeypatch.setattr(translator_module, "_translator_instance", object())
    cleared = []
    monkeypatch.setattr(transcribe._load_model, "cache_clear", lambda: cleared.append(1), raising=False)
    worker.unload_models()
    assert translator_module._translator_instance is None and cleared


@pytest.mark.parametrize("free, job_type, expected", [
    (1, "transcribe", [(True, False)]), (1, "translate", [(False, True)]),
    (1, "translate_batch", [(False, True)]), (1, "classify", []), (8, "transcribe", []),
])
def test_with_little_memory_only_one_kind_of_model_stays(monkeypatch, free, job_type, expected):
    monkeypatch.setattr(worker, "_free_memory_gb", lambda: free)
    calls = []
    monkeypatch.setattr(worker, "unload_models", lambda translation, speech: calls.append((translation, speech)))
    worker.make_room(job_type)
    assert calls == expected


def test_a_released_job_does_not_lose_an_attempt():
    job_id = start()
    jobs.release(jobs.claim_job())
    assert (read(job_id)["status"], read(job_id)["attempts"]) == ("queued", 0)


def test_the_worker_process_starts_and_stops():
    env = {
        **os.environ, "POSTGRES_DB": settings.POSTGRES_DB, "POSTGRES_HOST": settings.POSTGRES_HOST,
        "POSTGRES_PORT": str(settings.POSTGRES_PORT), "JWT_SECRET_KEY": "",
    }
    process = subprocess.Popen(
        [sys.executable, "-B", "-m", "app.worker"], cwd=Path(__file__).parents[1], env=env,
        stderr=subprocess.PIPE, text=True,
    )
    try:
        lines = iter(process.stderr.readline, "")
        assert any("Waiting for jobs" in line for line in lines)
        process.send_signal(signal.SIGTERM)
        assert process.wait(10) == 0
    finally:
        process.kill()
        process.stderr.close()

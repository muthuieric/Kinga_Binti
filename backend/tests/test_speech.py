"""Speech to text: which languages are allowed. No test loads a model."""

import pytest
from fastapi.testclient import TestClient

from app import worker
from app.main import app
from app.routers import transcribe

client = TestClient(app)


@pytest.fixture
def no_model(monkeypatch):
    def load():
        raise AssertionError("nothing may be transcribed")

    monkeypatch.setattr(transcribe, "_load_model", load)


@pytest.mark.parametrize("path", ["/api/transcribe", "/api/jobs/transcribe"])
@pytest.mark.parametrize("language", ["maa", "Maa", "mas", "Maasai", "masai", "luo"])
def test_maa_and_unknown_languages_are_refused(path, language, no_model, owner):
    res = client.post(path, files={"audio": ("a.webm", b"voice")}, data={"language": language})
    assert res.status_code == 400, res.text
    expected = "Unknown language" if language == "luo" else "Please type the story"
    assert expected in res.json()["detail"]
    assert owner.execute("SELECT count(*) FROM jobs").fetchone()[0] == 0


def test_maa_that_was_already_queued_is_refused_once(no_model):
    """E.g. sent just before an update."""
    with pytest.raises(worker.JobRefused, match="Please type the story"):
        worker._transcribe({"payload_file": b"voice", "payload_json": {"language": "maa"}})

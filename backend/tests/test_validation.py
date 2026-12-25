"""Input limits, and that the forms and the API agree on the accepted values."""

import io
import re
import wave
from pathlib import Path
from typing import get_args

import pytest
from fastapi.testclient import TestClient

from app import body_limit, schemas, signals, worker
from app.main import app
from app.routers import narratives, transcribe, translate
from test_storage import SUBMISSION

client = TestClient(app)


def submit(**changes):
    return client.post("/api/narratives/submit", json={**SUBMISSION, **changes})


@pytest.mark.parametrize(
    "changes",
    [
        {"narrative": "          "},
        {"narrative": " too short "},
        {"narrative": "x" * (schemas.NARRATIVE_MAX_CHARS + 1)},
        {"language": "Klingon"},
        {"age_band": "26-40"},
        {"gender": ""},
        {"sub_county": "Paris"},
        {"source_org": "   "},
        {"source_org": "x" * 101},
        {"label": "zzz"},
        {"narrative": "Simulizi \0 mbaya"},
        {"source_org": "CBO\0"},
    ],
    ids=str,
)
def test_invalid_submissions_are_rejected_and_not_stored(changes):
    assert submit(**changes).status_code == 422
    assert client.get("/api/narratives").json() == []


def test_accepted_values_are_normalised():
    assert submit(age_band="18-25", narrative="  Simulizi fupi  ", source_org=" CBO ").status_code == 201
    [record] = client.get("/api/narratives").json()
    assert (record["age_band"], record["narrative"], record["source_org"]) == ("18–25", "Simulizi fupi", "CBO")
    assert submit(narrative="x" * schemas.NARRATIVE_MAX_CHARS).status_code == 201


def test_under_18s_are_refused_until_the_rules_are_confirmed(monkeypatch):
    batch = {"narratives": [{**SUBMISSION, "age_band": "Under 18"}, SUBMISSION]}
    refused = submit(age_band="Under 18")
    assert refused.status_code == 400 and "under 18" in refused.json()["detail"]
    imported = client.post("/api/narratives/batch-import", json=batch).json()
    assert (imported["imported_count"], imported["rejected_count"]) == (1, 1)
    assert "Under 18" not in {r["age_band"] for r in client.get("/api/narratives").json()}

    monkeypatch.setattr(schemas, "UNDER_18_CONFIRMED", True)
    assert submit(age_band="Under 18").status_code == 201


def test_forms_and_api_accept_the_same_values():
    source = (Path(__file__).parents[2] / "frontend/src/shared/domain.ts").read_text(encoding="utf-8")

    def ts_list(name):
        return re.findall(r'"([^"]+)"', re.search(rf"{name} = \[(.*?)\]", source, re.S)[1])

    def ts_number(name):
        return int(re.search(rf"{name} = ([\d_]+)", source)[1].replace("_", ""))

    assert ts_list("NARRATIVE_LANGUAGES") == list(get_args(schemas.Language))
    assert ts_list("AGE_BANDS") == list(schemas.AGE_BANDS)
    assert f"UNDER_18_CONFIRMED: boolean = {str(schemas.UNDER_18_CONFIRMED).lower()};" in source
    assert schemas.UNDER_18 in schemas.AGE_BANDS
    errors = (Path(__file__).parents[2] / "frontend/src/shared/errors.ts").read_text(encoding="utf-8")
    assert narratives.UNDER_18_REFUSED in errors  # or it is shown in English only
    assert ts_list("GENDERS") == list(get_args(schemas.Gender))
    assert ts_list("SUB_COUNTY_NAMES") == list(get_args(schemas.SubCounty))
    assert ts_list("STANCES") == list(get_args(schemas.Stance))
    assert ts_list("REVIEW_STATES") == list(schemas.REVIEW_STATES)
    assert ts_number("REVIEW_NOTES_MAX_CHARS") == schemas.REVIEW_NOTES_MAX_CHARS
    assert ts_number("MIN_REVIEWED") == signals.MIN_REVIEWED
    assert set(narratives.SUB_COUNTY_COORDS) == set(get_args(schemas.SubCounty))
    labels = re.search(r"BACKEND_LABEL.*?\{(.*?)\}", source, re.S)[1]
    not_sure = re.search(r'LABEL_NOT_SURE = "(.*?)"', source)[1]
    assert [*re.findall(r'"([^"]+)"', labels), not_sure] == list(get_args(schemas.Label))
    assert ts_number("NARRATIVE_MIN_CHARS") == schemas.NARRATIVE_MIN_CHARS
    assert ts_number("NARRATIVE_MAX_CHARS") == schemas.NARRATIVE_MAX_CHARS
    assert ts_number("SOURCE_ORG_MAX_CHARS") == schemas.SOURCE_ORG_MAX_CHARS
    assert ts_number("TRANSLATE_MAX_CHARS") == translate.TRANSLATE_MAX_CHARS


@pytest.mark.parametrize("text", ["   ", "x" * (translate.TRANSLATE_MAX_CHARS + 1)], ids=["blank", "too long"])
def test_translation_text_is_limited(text):
    assert client.post("/api/jobs/translate", json={"text": text}).status_code == 422
    assert client.post("/api/jobs/translate/batch", json={"texts": ["ok", text]}).status_code == 422


@pytest.mark.parametrize("chunked", [False, True])
def test_oversized_bodies_are_refused(monkeypatch, chunked):
    monkeypatch.setattr(body_limit, "MAX_JSON_BYTES", 1000)
    body = b"x" * 2000
    res = client.post(
        "/api/narratives/submit",
        content=iter([body[:900], body[900:]]) if chunked else body,
        headers={"Origin": "http://localhost:3000", "Content-Type": "application/json"},
    )
    assert res.status_code == 413
    assert res.headers["access-control-allow-origin"] == "http://localhost:3000"


def upload(data):
    return client.post("/api/jobs/transcribe", files={"audio": ("a.wav", data, "audio/wav")})


def problem_with(data):
    """Why the worker refused a recording."""
    job_id = upload(data).json()["id"]
    assert worker.Worker().run_once()
    job = client.get(f"/api/jobs/{job_id}").json()
    assert job["status"] == "failed"
    return job["error_message"]


def test_audio_is_limited_before_any_model_loads(monkeypatch):
    def no_model():
        raise AssertionError("the model must not load")

    monkeypatch.setattr(transcribe, "_load_model", no_model)
    monkeypatch.setattr(transcribe, "MAX_AUDIO_BYTES", 100_000)
    assert upload(b"x" * 100_001).status_code == 413

    assert "ffmpeg" not in problem_with(b"not audio")

    monkeypatch.setattr(transcribe, "MAX_AUDIO_SECONDS", 2)
    long_recording = io.BytesIO()
    with wave.open(long_recording, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(8000)
        wf.writeframes(b"\0\0" * 8000 * 4)
    assert "long" in problem_with(long_recording.getvalue())

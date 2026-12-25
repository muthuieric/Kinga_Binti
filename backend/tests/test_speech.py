"""Speech to text: which languages and models are allowed. No test loads a model."""

import importlib.util
import os
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import worker
from app.config import settings
from app.main import app
from app.routers import transcribe

client = TestClient(app)
SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "compare_stt_sw.py"


@pytest.fixture
def no_model(monkeypatch):
    def load():
        raise AssertionError("nothing may be transcribed")

    monkeypatch.setattr(transcribe, "_load_model", load)


@pytest.mark.parametrize("language", ["maa", "Maa", "mas", "Maasai", "masai", "luo"])
def test_maa_and_unknown_languages_are_refused(language, no_model, owner):
    res = client.post("/api/jobs/transcribe", files={"audio": ("a.webm", b"voice")}, data={"language": language})
    assert res.status_code == 400, res.text
    expected = "Unknown language" if language == "luo" else "Please type the story"
    assert expected in res.json()["detail"]
    assert owner.execute("SELECT count(*) FROM jobs").fetchone()[0] == 0


def test_maa_that_was_already_queued_is_refused_once(no_model):
    """E.g. sent just before an update."""
    with pytest.raises(worker.JobRefused, match="Please type the story"):
        worker._transcribe({"payload_file": b"voice", "payload_json": {"language": "maa"}})


@pytest.fixture
def setup(monkeypatch, tmp_path):
    """setup(model) chooses a model, with nothing prepared."""
    monkeypatch.setitem(transcribe.SPEECH_MODELS, "paza-whisper-turbo", str(tmp_path))
    transcribe._load_model.cache_clear()

    def choose(name):
        monkeypatch.setattr(settings, "STT_MODEL", name)

    yield choose
    transcribe._load_model.cache_clear()


def test_whisper_small_is_the_default():
    code = "from app.config import settings; print(settings.STT_MODEL)"
    chosen = subprocess.run(
        [sys.executable, "-c", code], cwd=SCRIPT.parents[1] / "backend", capture_output=True, text=True,
        env={**os.environ, "STT_MODEL": ""},  # as in docker-compose.yml when .env does not name one
    )
    assert chosen.stdout.strip() == "whisper-small"
    assert transcribe.SPEECH_MODELS["whisper-small"] == "small"


@pytest.mark.parametrize(
    "model, reason", [("paza-whisper-turbo", "scripts.get_paza"), ("whisper-tiny", "must be one of")]
)
def test_a_model_that_is_not_set_up_is_reported_and_not_retried(setup, monkeypatch, model, reason):
    setup(model)
    status = client.get("/api/transcribe/status").json()
    assert status["available"] is False and reason in status["reason"]
    with pytest.raises(transcribe.SpeechUnavailable, match=reason):
        transcribe._load_model()
    monkeypatch.setattr(transcribe, "_read_audio", lambda audio: [0.0])
    with pytest.raises(worker.JobRefused, match="not available on this server"):
        worker._transcribe({"payload_file": b"voice", "payload_json": {"language": "swahili"}})


def test_paza_is_loaded_from_its_folder(setup, monkeypatch, tmp_path):
    faster_whisper = pytest.importorskip("faster_whisper")
    setup("paza-whisper-turbo")
    (tmp_path / "model.bin").write_text("x")
    loaded = []
    monkeypatch.setattr(settings, "STT_SHORT_WINDOW", False)
    monkeypatch.setattr(faster_whisper, "WhisperModel", lambda source, **_: loaded.append(source))
    transcribe._load_model()
    assert loaded == [str(tmp_path)]
    assert client.get("/api/transcribe/status").json() == {"available": True, "model": "paza-whisper-turbo"}


@pytest.mark.parametrize("short, frames", [(True, 1000 + 300), (False, 3000)])
def test_the_empty_part_of_the_window_is_cut_off(setup, monkeypatch, short, frames):
    """10 seconds of speech, filled up to 30 with zeros by faster-whisper; 3 seconds of them stay."""
    np = pytest.importorskip("numpy")
    faster_whisper = pytest.importorskip("faster_whisper")
    setup("whisper-small")
    options, seen = {}, []

    class Model:
        def __init__(self, source, **given):
            options.update(given)

        def encode(self, features):
            seen.append(features)

    monkeypatch.setattr(faster_whisper, "WhisperModel", Model)
    monkeypatch.setattr(settings, "STT_SHORT_WINDOW", short)
    monkeypatch.setattr(settings, "STT_CPU_THREADS", 1)
    model, _ = transcribe._load_model()
    features = np.zeros((80, 3000), np.float32)
    features[:, :1000] = 0.5
    model.encode(features)
    assert seen[0].shape == (80, frames) and seen[0][:, :1000].all()
    model.encode(np.ones((80, 3000), np.float32))  # a full window stays as it is
    assert seen[1].shape == (80, 3000)
    assert (options["compute_type"], options["cpu_threads"]) == ("int8", 1)


def test_the_speech_settings_reach_the_model(monkeypatch):
    seen = {}

    class Model:
        def transcribe(self, samples, **options):
            seen.update(options)
            return [], None

    monkeypatch.setattr(transcribe, "_read_audio", lambda audio: [0.0])
    monkeypatch.setattr(transcribe, "_load_model", lambda: (Model(), "cpu"))
    transcribe.transcribe_recording(b"voice", "swahili")
    assert seen == {"language": "sw", "beam_size": 1, "vad_filter": True}  # the defaults
    monkeypatch.setattr(settings, "STT_BEAM_SIZE", 5)
    monkeypatch.setattr(settings, "STT_VAD", False)
    transcribe.transcribe_recording(b"voice", "english")
    assert seen == {"language": "en", "beam_size": 5, "vad_filter": False}
    monkeypatch.setattr(settings, "STT_MODEL", "paza-whisper-turbo")
    transcribe.transcribe_recording(b"voice", "swahili")
    assert seen["temperature"] == 0  # see MODEL_OPTIONS


# --- scripts/compare_stt_sw.py -------------------------------------------------------------------


@pytest.fixture(scope="module")
def compare():
    spec = importlib.util.spec_from_file_location("compare_stt_sw", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize(
    "said, heard, errors",
    [
        ("Habari ya asubuhi.", "habari, ya ASUBUHI", 0),
        ("Ng'ombe wetu", "ng\u2019ombe wetu", 0),
        ("moja mbili tatu", "moja tatu", 1),
        ("moja mbili", "moja mbili tatu nne", 2),
        ("moja mbili tatu", "moja mbele tatu", 1),
        ("moja mbili", "", 2),
        ("moja", "mbili tatu nne", 3),
    ],
)
def test_word_errors(compare, said, heard, errors):
    assert compare.word_errors(compare.words(said), compare.words(heard)) == errors


def test_comparison_skips_a_model_that_cannot_run(compare, monkeypatch, tmp_path, capsys):
    monkeypatch.setenv("TRANSLATION_CACHE_DIR", str(tmp_path))
    monkeypatch.setattr(compare, "free_memory_gb", lambda: 8)
    assert compare.compare("paza-whisper-turbo", [tmp_path / "a.wav"], show=False) is None
    assert "scripts.get_paza" in capsys.readouterr().out
    monkeypatch.setattr(compare, "free_memory_gb", lambda: 0.5)
    monkeypatch.setattr(compare.subprocess, "Popen", None)  # not even started
    assert compare.compare("whisper-small", [tmp_path / "a.wav"], show=False) is None
    assert "Skipped" in capsys.readouterr().out


@pytest.mark.parametrize("here, asked", [(True, [True]), (False, [True, False])])
def test_a_downloaded_model_needs_no_internet(setup, monkeypatch, here, asked):
    faster_whisper = pytest.importorskip("faster_whisper")
    setup("whisper-small")
    seen = []

    def model(source, local_files_only=False, **_):
        seen.append(local_files_only)
        if local_files_only and not here:
            raise FileNotFoundError

    monkeypatch.setattr(settings, "STT_SHORT_WINDOW", False)
    monkeypatch.setattr(faster_whisper, "WhisperModel", model)
    transcribe._load_model()
    assert seen == asked

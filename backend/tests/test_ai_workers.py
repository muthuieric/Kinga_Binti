"""The AI models: one job at a time, no blocked requests, no leftovers. No model is loaded."""

import io
import tempfile
import threading
import time
import wave
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.nlp import translator as translator_module
from app.nlp.translator import MaaTranslator, check_availability
from app.routers import transcribe

client = TestClient(app)


class FakeModel:
    """Tokenizer and model in one. Its output names the language and adapter in use at the end."""

    adapter = True
    src_lang = None
    unk_token_id = "<unk>"
    eos_token_id = "</s>"

    def __call__(self, text, add_special_tokens=True, **_):
        return {"text": text} if add_special_tokens else {"input_ids": [7, 8]}

    def convert_tokens_to_ids(self, code):
        return code

    @contextmanager
    def disable_adapter(self):
        self.adapter = False
        yield
        self.adapter = True

    def generate(self, text, forced_bos_token_id, **_):
        time.sleep(0.02)
        return [f"{text}|{self.src_lang}|{forced_bos_token_id}|{self.adapter}"]

    def batch_decode(self, generated, **_):
        return generated


def test_simultaneous_translations_do_not_mix_languages():
    pytest.importorskip("torch")
    translator = MaaTranslator()
    translator.tokenizer = translator.model = FakeModel()
    translator._loaded = True
    pairs = [("english", "maa"), ("swahili", "english"), ("english", "swahili")] * 5
    expected = {
        ("english", "maa"): "t|eng_Latn|<unk>|True",  # see MAA_TOKEN in translator.py
        ("swahili", "english"): "t|swh_Latn|eng_Latn|False",
        ("english", "swahili"): "t|eng_Latn|swh_Latn|False",
    }
    with ThreadPoolExecutor(15) as pool:
        results = pool.map(lambda p: translator.translate("t", p[1], source_lang=p[0]), pairs)
    assert [r["translated_text"] for r in results] == [expected[p] for p in pairs]


class SmallTokenizer:
    """Has only what add_maa_token() needs."""

    unk_token_id = 3

    def __init__(self, size):
        self.size, self.added = size, {}

    def add_tokens(self, tokens, special_tokens):
        assert special_tokens  # or it would show up in translations
        for token in tokens:
            self.added[token] = self.size + len(self.added)

    def convert_tokens_to_ids(self, token):
        return self.added.get(token, self.unk_token_id)


def test_the_maa_token_gets_the_number_it_has_in_the_adapter():
    tokenizer = SmallTokenizer(256204)  # like NLLB-200, which does not know Maa
    translator_module.add_maa_token(tokenizer)
    translator_module.add_maa_token(tokenizer)
    assert tokenizer.added == {"mas_Latn": 256204}
    with pytest.raises(RuntimeError, match="do not fit together"):
        translator_module.add_maa_token(SmallTokenizer(1000))


def test_the_downloaded_tokenizer_fits_the_adapter():
    """Reads small files only, no weights. Skipped where the models are not downloaded."""
    transformers = pytest.importorskip("transformers")
    snapshot = translator_module._local_snapshot(
        settings.TRANSLATION_BASE_MODEL, settings.TRANSLATION_CACHE_DIR
    )
    if not snapshot:
        pytest.skip("The base model is not downloaded.")
    tokenizer = transformers.AutoTokenizer.from_pretrained(snapshot, local_files_only=True)
    # If a later version knows Maa, the comment at MAA_TOKEN is out of date.
    assert tokenizer.convert_tokens_to_ids("mas_Latn") == tokenizer.unk_token_id
    translator_module.add_maa_token(tokenizer)
    assert len(tokenizer) == 256205


@pytest.mark.parametrize(
    "start, ids, first_token",
    [("unk", None, "<unk>"), ("mas_Latn", None, "mas_Latn"), ("none", [[7, 8, 2, 3]], None)],
)
def test_how_maa_output_starts(monkeypatch, start, ids, first_token):
    pytest.importorskip("torch")
    monkeypatch.setattr(settings, "TRANSLATION_MAA_START", start)
    seen = {}

    class Recorder(FakeModel):
        unk_token_id, eos_token_id = (3, 2) if start == "none" else ("<unk>", "</s>")

        def generate(self, **kwargs):
            seen.update(kwargs)
            return [""]

    translator = MaaTranslator()
    translator.tokenizer = translator.model = Recorder()
    translator._loaded = True
    translator.translate("t", "maa")
    assert seen["forced_bos_token_id"] == first_token
    assert (seen["input_ids"].tolist() if ids else None) == ids
    # Other languages are not affected.
    translator.translate("t", "swahili")
    assert seen["forced_bos_token_id"] == "swh_Latn"


def test_an_unknown_start_is_refused(monkeypatch):
    monkeypatch.setattr(settings, "TRANSLATION_MAA_START", "maa")
    with pytest.raises(ValueError, match="TRANSLATION_MAA_START"):
        MaaTranslator()


def test_other_requests_are_answered_during_a_translation(monkeypatch):
    started, release = threading.Event(), threading.Event()

    class Slow:
        _loaded = True

        def translate(self, *_):
            started.set()
            assert release.wait(10)
            return {"target_language": "Maa"}

    monkeypatch.setattr(translator_module, "_translator_instance", Slow())
    # One client, entered once: all requests share one event loop, as on a server.
    from app import database

    monkeypatch.setattr("app.main.open_pool", lambda: None)
    monkeypatch.setattr("app.main.close_pool", lambda: None)
    assert database._pool is not None
    with client, ThreadPoolExecutor(60) as pool:
        # More translations than the 40 threads that answer ordinary requests.
        waiting = [pool.submit(client.post, "/api/translate", json={"text": "x"}) for _ in range(50)]
        try:
            assert started.wait(10)
            assert pool.submit(client.get, "/api/narratives").result(5).status_code == 200
            assert not any(w.done() for w in waiting)
        finally:
            release.set()
        assert {w.result(20).status_code for w in waiting} == {200}


def cache_model(root, name, *files, commit="abc", ref="abc"):
    model = root / ("models--" + name.replace("/", "--"))
    (model / "snapshots" / commit).mkdir(parents=True)
    (model / "refs").mkdir()
    (model / "refs" / "main").write_text(ref)
    for f in files:
        (model / "snapshots" / commit / f).write_text("x")
    return model / "snapshots" / commit


BASE_FILES = ("config.json", "pytorch_model.bin")


def test_downloaded_weights_are_found(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "TRANSLATOR_ENABLED", True)
    monkeypatch.setattr(settings, "TRANSLATION_CACHE_DIR", str(tmp_path))
    monkeypatch.setattr(translator_module.importlib.util, "find_spec", lambda name: object())

    def found():
        report = check_availability()
        assert report["available"] is report["weights_present"]
        return report["available"]

    assert not found()
    cache_model(tmp_path, settings.TRANSLATION_BASE_MODEL, *BASE_FILES)
    assert not found()  # the adapter is still missing
    adapter = cache_model(tmp_path, settings.TRANSLATION_ADAPTER_MODEL, "adapter_config.json")
    assert not found()  # its download was interrupted
    weights = adapter / "adapter_model.safetensors"
    weights.symlink_to(tmp_path / "blob")
    assert not found()  # a link to a file that does not exist
    (tmp_path / "blob").write_text("x")
    assert found()


def test_weights_of_another_version_do_not_count(tmp_path):
    cache_model(tmp_path, "org/model", *BASE_FILES, commit="old", ref="new")
    assert translator_module._local_snapshot("org/model", str(tmp_path)) is None


# --- Speech to text ------------------------------------------------------------------------------


def recording(seconds):
    data = io.BytesIO()
    with wave.open(data, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(8000)
        wf.writeframes(b"\1\0" * int(8000 * seconds))
    return data.getvalue()


class Whisper:
    def transcribe(self, samples, **_):
        assert len(samples) == 16000
        if self.broken:
            raise ValueError("secret detail")
        return iter([type("Segment", (), {"text": " Habari "})]), None


@pytest.mark.parametrize(
    "audio, broken, status, text",
    [
        (recording(1), False, 200, '"transcript":"Habari"'),
        (recording(1), True, 500, "Please try again"),
        (b"not audio", False, 400, "could not be read"),
        (recording(1)[:20], False, 400, "could not be read"),
        (recording(0), False, 400, "detail"),
        (b"", False, 400, "empty"),
    ],
)
def test_transcription_leaves_no_files_behind(monkeypatch, tmp_path, audio, broken, status, text):
    model = Whisper()
    model.broken = broken
    monkeypatch.setattr(transcribe, "_load_model", lambda: (model, "cpu"))
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    res = client.post("/api/transcribe", files={"audio": ("a.webm", audio, "audio/webm")})
    assert res.status_code == status, res.text
    assert text in res.text
    assert "secret" not in res.text
    assert list(tmp_path.iterdir()) == []


def test_missing_ffmpeg_is_not_blamed_on_the_recording(monkeypatch, tmp_path):
    monkeypatch.setenv("PATH", str(tmp_path))
    res = client.post("/api/transcribe", files={"audio": ("a.wav", recording(1), "audio/wav")})
    assert res.status_code == 503

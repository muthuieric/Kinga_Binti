"""The optional CTranslate2 engine of the translator. No model is loaded."""

import os
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import worker
from app.config import settings
from app.main import app
from app.nlp import translator as tr

client = TestClient(app)
BACKEND = Path(__file__).resolve().parents[1]


@pytest.fixture
def engine(monkeypatch, tmp_path):
    """engine(name) chooses an engine, with nothing prepared for it."""
    monkeypatch.setattr(tr, "FAST_MODELS", {"native": str(tmp_path / "a"), "maa": str(tmp_path / "b")})
    monkeypatch.setattr(tr, "_translator_instance", None)
    monkeypatch.setattr(tr, "_local_snapshot", lambda *_: str(tmp_path))
    monkeypatch.setattr(tr.importlib.util, "find_spec", lambda name: True)
    return lambda name: monkeypatch.setattr(settings, "TRANSLATION_ENGINE", name)


def test_pytorch_is_the_default():
    code = "from app.config import settings; print(settings.TRANSLATION_ENGINE)"
    chosen = subprocess.run(
        [sys.executable, "-c", code], cwd=BACKEND, capture_output=True, text=True,
        env={**os.environ, "TRANSLATION_ENGINE": ""},  # as in docker-compose.yml when .env does not name one
    )
    assert chosen.stdout.strip() == "pytorch"
    assert tr.ENGINES["pytorch"] is tr.MaaTranslator


@pytest.mark.parametrize(
    "name, reason", [("ctranslate2", "scripts.get_fast_translator"), ("onnx", "must be one of")]
)
def test_an_engine_that_is_not_set_up_is_reported_and_not_retried(engine, name, reason):
    engine(name)
    status = client.get("/api/translate/status").json()
    assert status["available"] is False and reason in status["reason"]
    res = client.post("/api/translate", json={"text": "Hello.", "target_language": "swahili"})
    assert res.status_code == 503 and reason in res.json()["detail"]
    job = {"payload_json": {"text": "Hello.", "target_language": "maa", "source_language": "english",
                            "max_new_tokens": 9}}
    with pytest.raises(worker.JobRefused, match="not available on this server"):
        worker._translate(job)


class Tokens:
    """A tokenizer whose token numbers are easy to read."""

    unk_token_id, eos_token_id = 3, 2
    names = {2: "</s>", 3: "<unk>", 10: "eng_Latn", 11: "swh_Latn", 256204: "mas_Latn", 20: "t"}
    src_lang = None

    def __call__(self, text, add_special_tokens=True, **_):
        return {"input_ids": [self.convert_tokens_to_ids(self.src_lang), 20, 2] if add_special_tokens else [20]}

    def convert_tokens_to_ids(self, token):
        ids = {name: number for number, name in self.names.items()}
        return [ids[t] for t in token] if isinstance(token, list) else ids[token]

    def convert_ids_to_tokens(self, ids):
        return [self.names[i] for i in ids]

    def batch_decode(self, generated, **_):
        return [" ".join(self.convert_ids_to_tokens(ids)) for ids in generated]


@pytest.mark.parametrize(
    "start, source, target, model, sent, prefix",
    [
        ("unk", "english", "swahili", "native", ["eng_Latn", "t", "</s>"], [["swh_Latn"]]),
        ("unk", "swahili", "english", "native", ["swh_Latn", "t", "</s>"], [["eng_Latn"]]),
        ("unk", "english", "maa", "maa", ["eng_Latn", "t", "</s>"], [["<unk>"]]),
        ("mas_Latn", "english", "maa", "maa", ["eng_Latn", "t", "</s>"], [["mas_Latn"]]),
        ("none", "english", "maa", "maa", ["t", "</s>", "<unk>"], None),
        ("unk", "swahili", "maa", "native", ["swh_Latn", "t", "</s>"], [["<unk>"]]),
    ],
)
def test_the_fast_engine_asks_for_the_same_as_pytorch(monkeypatch, start, source, target, model, sent, prefix):
    """The adapter only for English -> Maa, and the same first token. See MAA_TOKEN in translator.py."""
    monkeypatch.setattr(settings, "TRANSLATION_MAA_START", start)
    seen = {}

    class Fake:
        def __init__(self, name):
            self.name = name

        def translate_batch(self, texts, **options):
            seen.update(options, model=self.name, sent=texts[0])
            return [type("Result", (), {"hypotheses": [["t"]]})]

    translator = tr.FastTranslator(num_beams=1, max_new_tokens=50)
    translator.tokenizer = Tokens()
    translator.model = {"native": Fake("native"), "maa": Fake("maa")}
    translator._loaded = True
    result = translator.translate("t", target, source_lang=source)
    assert (seen["model"], seen["sent"], seen["target_prefix"]) == (model, sent, prefix)
    assert (seen["beam_size"], seen["max_decoding_length"], seen["no_repeat_ngram_size"]) == (1, 50, 3)
    assert result["translated_text"] == "t"
    assert (result["adapter"] is not None) == (model == "maa")


def test_the_adapter_is_merged_as_peft_applies_it():
    torch = pytest.importorskip("torch")
    from scripts.get_fast_translator import _merge

    class Small(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.q_proj = torch.nn.Linear(4, 6, bias=False)
            self.shared = torch.nn.Embedding(6, 4)
            self.lm_head = torch.nn.Linear(4, 6, bias=False)
            self.lm_head.weight = self.shared.weight  # tied, as in NLLB

    parts = {f"base_model.model.{m}.lora_{ab}.weight": torch.randn(*shape)
             for m in ("q_proj", "lm_head") for ab, shape in (("A", (16, 4)), ("B", (6, 16)))}
    adapter = type("File", (), {"keys": parts.keys, "get_tensor": parts.get})
    model = Small()
    words, before = model.shared.weight.detach().clone(), model.q_proj.weight.detach().clone()
    _merge(model, adapter)
    a, b = (parts[f"base_model.model.q_proj.lora_{ab}.weight"] for ab in "AB")
    assert torch.allclose(model.q_proj.weight, before + 2 * b @ a, atol=1e-5)
    a, b = (parts[f"base_model.model.lm_head.lora_{ab}.weight"] for ab in "AB")
    assert torch.allclose(model.lm_head.weight, words + 2 * b @ a, atol=1e-5)
    assert torch.equal(model.shared.weight, words)  # the word embeddings are not changed

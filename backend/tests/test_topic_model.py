"""The trained topic model: its fallback to keywords, and scripts/topic_model.py. Downloads nothing."""

import json

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.nlp import topic_model
from app.nlp.topic_model import LABELS
from scripts import topic_model as script
from test_storage import SUBMISSION

client = TestClient(app)
STORY = "Tulikutana sokoni kuzungumza"  # no keywords
GUESS = {"FGM": 0.7, "Child marriage": 0.1, "Other": 0.1, "None": 0.1}


@pytest.fixture(autouse=True)
def fresh(monkeypatch, tmp_path):
    monkeypatch.setattr(topic_model, "_loaded", False)
    monkeypatch.setattr(topic_model, "_model", None)
    monkeypatch.setattr(topic_model, "MODEL_DIR", tmp_path / "topic-classifier")


def switch_on(monkeypatch, predict, usable=True):
    class Model:
        pass

    model = Model()
    model.predict = predict
    topic_model.MODEL_DIR.mkdir()
    (topic_model.MODEL_DIR / "report.json").write_text(json.dumps({"usable": usable}))
    monkeypatch.setattr(topic_model.TopicModel, "load", classmethod(lambda cls, folder: model))
    monkeypatch.setattr(settings, "TOPIC_CLASSIFIER", "model")


def test_keywords_are_the_default(monkeypatch):
    monkeypatch.setattr(topic_model.TopicModel, "load", lambda folder: pytest.fail("loaded"))
    result = topic_model.analyze("Ukeketaji umefanyika", "Swahili")
    assert (result["engine"], result["prediction_label"]) == ("keywords", "FGM")


def test_the_model_decides_the_topic(monkeypatch):
    switch_on(monkeypatch, lambda text: GUESS)
    result = topic_model.analyze(STORY, "Swahili")
    assert (result["engine"], result["prediction_label"], result["prediction_score"]) == ("model", "FGM", 0.7)
    assert result["confidence_breakdown"] == GUESS and result["detected_markers"] == []
    assert result["discourse_stance"] == "Needs review"

    saved = client.post("/api/narratives/submit", json={**SUBMISSION, "narrative": STORY})
    assert saved.status_code == 201 and saved.json()["analysis"]["prediction_label"] == "FGM"
    [listed] = client.get("/api/narratives").json()
    assert (listed["engine"], listed["prediction_label"]) == ("model", "FGM")
    report = client.get("/api/narratives/validation-report").json()
    assert report["engines"] == {"model": 1}


def fail(text):
    raise RuntimeError(text)


@pytest.mark.parametrize("predict, usable", [(fail, True), (lambda text: None, True), (lambda text: GUESS, False)])
def test_keywords_take_over(monkeypatch, caplog, predict, usable):
    """After a failure, for a story that is too long, and for a model that is no better."""
    switch_on(monkeypatch, predict, usable)
    result = topic_model.analyze(STORY, "Swahili")
    assert (result["engine"], result["prediction_label"]) == ("keywords", "None")
    assert STORY not in caplog.text


def test_keywords_take_over_without_a_model(monkeypatch, caplog):
    monkeypatch.setattr(settings, "TOPIC_CLASSIFIER", "model")
    assert [topic_model.analyze(STORY, "Swahili")["engine"] for _ in range(2)] == ["keywords"] * 2
    assert caplog.text.count("cannot be used") == 1  # tried once, not for every story


# --- Training ------------------------------------------------------------------------------------

WORDS = dict(zip(LABELS, ("kisu", "harusi", "maji", "soko")))


def record(i, label, **changes):
    return {
        "origin": "field", "is_synthetic": False, "consent_given": True, "source_org": "Group A",
        "narrative": f"{WORDS.get(label, 'x')} {WORDS.get(label, 'x')} simulizi {i}", "language": "Swahili",
        "review_label": label, **changes,
    }


def write(tmp_path, records):
    path = tmp_path / "stories.json"
    path.write_text(json.dumps(records))
    return path


def test_only_reviewed_field_stories_are_used(tmp_path):
    records = [record(1, "FGM")] + [record(2, "FGM", **c) for c in (
        {"origin": "unverified"}, {"origin": "generated_sample", "is_synthetic": True},
        {"consent_given": False}, {"review_label": None}, {"review_label": "Not sure"},
        {"source_org": "DEMO_SEED (not a real organisation)"},
    )]
    parts = script.read_stories(write(tmp_path, records), [])
    assert [s.text for part in parts.values() for s in part] == [records[0]["narrative"]]


def test_test_stories_are_never_learned_from(tmp_path):
    records = [record(i, LABELS[i % 4]) for i in range(200)]
    records += [record(i, LABELS[i % 4], source_org="Group B") for i in range(0, 300, 10)]
    same = {**records[3], "narrative": records[3]["narrative"].upper() + "!"}
    parts = script.read_stories(write(tmp_path, [*records, same]), [" group b "])
    texts = {name: {script._normal(s.text) for s in part} for name, part in parts.items()}
    assert len(parts["external"]) == 30
    names = list(texts)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            assert not texts[a] & texts[b], (a, b)
    # More stories do not move the others.
    more = script.read_stories(write(tmp_path, records + [record(i, "FGM") for i in range(900, 990)]), ["Group B"])
    assert texts["test"] <= {script._normal(s.text) for s in more["test"]}
    with pytest.raises(SystemExit, match="group c"):
        script.read_stories(write(tmp_path, records), ["Group C"])


def test_a_wrong_file_is_not_quoted(tmp_path):
    path = tmp_path / "stories.json"
    path.write_text("a secret story")
    with pytest.raises(SystemExit) as stopped:
        script.read_stories(path, [])
    assert "secret" not in str(stopped.value)


@pytest.fixture
def tiny_base(tmp_path):
    """A very small untrained model that knows a few words."""
    import torch
    from tokenizers import Tokenizer, models, pre_tokenizers, processors
    from transformers import BertConfig, BertModel, PreTrainedTokenizerFast

    words = ["[PAD]", "[UNK]", "[CLS]", "[SEP]", *WORDS.values()]
    tokenizer = Tokenizer(models.WordLevel({w: i for i, w in enumerate(words)}, unk_token="[UNK]"))
    tokenizer.pre_tokenizer = pre_tokenizers.Whitespace()
    tokenizer.post_processor = processors.TemplateProcessing(
        single="[CLS] $A [SEP]", special_tokens=[("[CLS]", 2), ("[SEP]", 3)])
    folder = tmp_path / "base"
    torch.manual_seed(1)
    PreTrainedTokenizerFast(
        tokenizer_object=tokenizer, pad_token="[PAD]", unk_token="[UNK]", cls_token="[CLS]", sep_token="[SEP]",
    ).save_pretrained(folder)
    BertModel(BertConfig(
        vocab_size=len(words), hidden_size=16, num_hidden_layers=1, num_attention_heads=2, intermediate_size=16,
    )).save_pretrained(folder)
    return folder


def test_training_from_the_file_to_the_app(tmp_path, tiny_base, monkeypatch, capsys):
    stories = write(tmp_path, [record(i, LABELS[i % 4]) for i in range(240)]
                    + [record(i, LABELS[i % 4], source_org="Group B") for i in range(500, 520)])
    output = tmp_path / "topic-classifier"
    arguments = ["train", str(stories), "--holdout-org", "Group B", "--output", str(output),
                 "--base-model", str(tiny_base), "--learning-rate", "0.01", "--epochs", "20", "--patience", "20"]
    script.main(arguments)
    report = json.loads((output / "report.json").read_text())
    assert report["usable"] and report["target_met"] and report["problems"] == []
    assert report["results"]["external"]["stories"] == 20
    assert report["results"]["test"]["speed"]["tokens_per_second"] > 0
    printed = capsys.readouterr().out
    assert "TOPIC_CLASSIFIER=model" in printed
    for text in (printed, json.dumps(report)):
        assert "simulizi" not in text
    assert output.stat().st_mode & 0o077 == 0

    monkeypatch.setattr(settings, "TOPIC_CLASSIFIER", "model")
    result = topic_model.analyze("harusi harusi", "Swahili")
    assert (result["engine"], result["prediction_label"]) == ("model", "Child marriage")
    assert topic_model.analyze("soko " * 600, "Swahili")["engine"] == "keywords"  # too long to read

    script.main(["evaluate", str(stories), "--holdout-org", "Group B", "--model", str(output)])
    assert "External test: 20 stories" in capsys.readouterr().out
    with pytest.raises(SystemExit, match="exists already"):
        script.main(arguments)


def test_too_few_stories(tmp_path, tiny_base, capsys):
    stories = write(tmp_path, [record(i, LABELS[i % 4]) for i in range(40)])
    output = tmp_path / "topic-classifier"
    arguments = ["train", str(stories), "--output", str(output), "--base-model", str(tiny_base), "--epochs", "1"]
    with pytest.raises(SystemExit, match="Not enough reviewed stories"):
        script.main(arguments)
    assert not output.exists()
    script.main([*arguments, "--try-out"])
    assert json.loads((output / "report.json").read_text())["usable"] is False
    script.main(["check", str(stories)])
    assert "Not enough yet" in capsys.readouterr().out


def test_folds_are_alike_and_share_no_text():
    stories = [script.Story(f"simulizi {i}", ("Swahili", "Maa")[i % 8 // 4], LABELS[i % 4]) for i in range(200)]
    stories += [s._replace(text=s.text.upper() + "!") for s in stories[:5]]
    folds = script.make_folds(stories, 5)
    assert sorted(s for fold in folds for s in fold) == sorted(stories)
    # The order of the file makes no difference.
    assert [set(fold) for fold in folds] == [set(fold) for fold in script.make_folds(stories[::-1], 5)]
    for i, fold in enumerate(folds):
        texts = {script._normal(s.text) for s in fold}
        for label in LABELS:
            for language in ("Swahili", "Maa"):
                assert len({script._normal(s.text) for s in fold if s[1:] == (language, label)}) == 5
        for other in folds[i + 1:]:
            assert not texts & {script._normal(s.text) for s in other}


def test_cross_validation(tmp_path, tiny_base, monkeypatch, capsys):
    stories = write(tmp_path, [record(i, LABELS[i % 4]) for i in range(160)]
                    + [record(i, LABELS[i % 4], source_org="Group B") for i in range(500, 520)])
    arguments = ["crossvalidate", str(stories), "--holdout-org", "Group B", "--folds", "4",
                 "--base-model", str(tiny_base), "--learning-rate", "0.01", "--epochs", "20", "--patience", "20"]
    before, fit, seen = set(tmp_path.rglob("*")), script.fit, []

    def watch(parts, args):
        texts = {name: {s.text for s in part} for name, part in parts.items()}
        assert not (texts["test"] & texts["learn"] or texts["test"] & texts["choose"] or texts["choose"] & texts["learn"])
        seen.extend(texts["test"])
        return fit(parts, args)

    monkeypatch.setattr(script, "fit", watch)
    script.main(arguments)
    printed = capsys.readouterr().out
    assert len(seen) == len(set(seen)) == 160  # each once, and none of the external organisation
    assert "4-fold cross-validation: 160 stories, each tested once" in printed
    assert "standard deviation" in printed and "Swahili: macro F1" in printed
    assert "simulizi" not in printed
    assert set(tmp_path.rglob("*")) == before  # saves nothing

    few = write(tmp_path, [record(i, LABELS[i % 4]) for i in range(40)])
    with pytest.raises(SystemExit, match="Not enough reviewed stories"):
        script.main(["crossvalidate", str(few), "--base-model", str(tiny_base)])

"""
What a story is about: by a trained model if there is one, else by the keyword lexicon.

The app comes without a model. scripts/topic_model.py trains one from reviewed stories, and
TOPIC_CLASSIFIER=model switches it on. The keywords still mark the words and suggest the stance, and
take over whenever the model is missing, was not better than they are, fails, or gets a story that is
longer than it can read. `engine` says who made the guess: "model" or "keywords".
"""

import json
import logging
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..config import settings
from .classifier import classifier_engine

logger = logging.getLogger("topic_model")

LABELS = ("FGM", "Child marriage", "Other", "None")
MODEL_DIR = Path(settings.TRANSLATION_CACHE_DIR) / "topic-classifier"
REPORT = "report.json"
MAX_TOKENS = 512  # what mBERT and AfroXLMR can read at once


class TopicModel:
    """A sequence classifier with the four labels."""

    def __init__(self, model: Any, tokenizer: Any):
        self.model, self.tokenizer = model.eval(), tokenizer

    @classmethod
    def load(cls, folder: Path) -> "TopicModel":
        """From the disk only: nothing is downloaded, and no code from the folder is run."""
        from transformers import AutoModelForSequenceClassification, AutoTokenizer

        model = AutoModelForSequenceClassification.from_pretrained(
            folder, local_files_only=True, use_safetensors=True
        )
        if tuple(model.config.id2label[i] for i in range(len(model.config.id2label))) != LABELS:
            raise ValueError("The model has other labels than the app.")
        return cls(model, AutoTokenizer.from_pretrained(folder, local_files_only=True))

    def predict(self, text: str) -> Optional[Dict[str, float]]:
        """The probability of each label, or None if the text is too long to be read completely."""
        import torch

        encoded = self.tokenizer(text, return_tensors="pt", truncation=False, verbose=False)
        if encoded["input_ids"].shape[1] > MAX_TOKENS:
            return None
        with torch.inference_mode():
            logits = self.model(**encoded.to(self.model.device)).logits[0]
        return {k: round(float(p), 4) for k, p in zip(LABELS, logits.softmax(-1))}


_lock = threading.Lock()
_loaded = False
_model: Optional[TopicModel] = None


def _get_model() -> Optional[TopicModel]:
    """Loads the model once. After a failure, the keywords are used until the next start."""
    global _loaded, _model
    if settings.TOPIC_CLASSIFIER != "model":
        return None
    with _lock:
        if not _loaded:
            _loaded = True
            try:
                report = json.loads((MODEL_DIR / REPORT).read_text(encoding="utf-8"))
                if not report["usable"]:
                    raise ValueError(f"Its {REPORT} says that it is not usable.")
                _model = TopicModel.load(MODEL_DIR)
                logger.info("Loaded the topic model.")
            except Exception as exc:  # whatever is wrong, stories can still be recorded
                logger.error("The topic model cannot be used, so keywords are: %s", exc)
        return _model


def with_guess(keywords: Dict[str, Any], guess: Optional[Dict[str, float]]) -> Dict[str, Any]:
    """The analysis by the keywords, with the topic from the model if it has one."""
    if not guess:
        return {**keywords, "engine": "keywords"}
    label = max(guess, key=guess.get)
    stance = keywords["discourse_stance"]
    if label in ("FGM", "Child marriage") and stance == "Neutral / Descriptive":
        stance = "Needs review"  # the keywords saw nothing, but the model did
    return {
        **keywords, "prediction_label": label, "prediction_score": guess[label],
        "confidence_breakdown": guess, "discourse_stance": stance, "engine": "model",
    }


def analyze(text: str, language: str) -> Dict[str, Any]:
    """Like classifier_engine.analyze_text(), plus `engine`."""
    guess = None
    model = _get_model()
    if model:
        try:
            guess = model.predict(text)
        except Exception as exc:
            # The type only: a message could quote the story.
            logger.error("The topic model failed, so keywords are used: %s", type(exc).__name__)
    return with_guess(classifier_engine.analyze_text(text, language), guess)


def keyword_labels(texts: List[str], languages: List[str]) -> List[str]:
    return [
        classifier_engine.analyze_text(t, lang)["prediction_label"] for t, lang in zip(texts, languages)
    ]

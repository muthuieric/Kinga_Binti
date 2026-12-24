"""Keyword matches must never be presented as a verdict on what the narrator believes."""

import pytest

from app.nlp.classifier import classifier_engine


def stance(text, language="English"):
    return classifier_engine.analyze_text(text, language)["discourse_stance"]


@pytest.mark.parametrize(
    "text",
    [
        "My daughter was taken for the cut and she nearly died from bleeding. I regret it.",
        "I was forced into child marriage at thirteen and I ran away.",
        "We do not practise female circumcision here any more.",
        "The elders are cutting trees near the river.",
        "Every girl must go through female circumcision before she marries.",
    ],
    ids=["survivor testimony", "survivor of marriage", "negation", "homonym", "endorsement"],
)
def test_keyword_matches_need_review(text):
    assert stance(text) == "Needs review"


def test_advocacy_and_neutral_text_keep_their_stance():
    assert stance("Stop FGM and protect girls in our village.") == "Challenging / Resisting Practice"
    assert stance("The rains came early and the cattle are healthy.") == "Neutral / Descriptive"

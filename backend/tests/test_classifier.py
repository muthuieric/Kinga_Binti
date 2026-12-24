"""Keyword matches must never be presented as a verdict on what the narrator believes."""

import pytest

from app import database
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


def test_old_verdicts_are_shown_as_needing_review_but_not_rewritten():
    old = "Perpetuating / Cultural Affirmation"
    metadata = {
        "age_band": "Over 40",
        "gender": "Female",
        "sub_county": "Narok North",
        "source_org": "Test CBO",
        "consent_given": True,
    }
    database.save_narrative_record(metadata, {"narrative": "Simulizi", "discourse_stance": old})
    assert [r["discourse_stance"] for r in database.get_all_records()] == ["Needs review"]
    assert database._load_json_docs()[0]["discourse_stance"] == old

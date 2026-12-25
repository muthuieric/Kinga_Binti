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


def analyse(text, language="English"):
    return classifier_engine.analyze_text(text, language)


@pytest.mark.parametrize(
    "text, language",
    [
        ("The men are cutting trees near the river.", "English"),
        ("She was cutting hair at the salon.", "English"),
        ("The traditional cutting of timber provides income.", "English"),
        ("CUTTING down the old tall trees causes erosion.", "English"),
        ("Tree cutting and wood-cutting are banned here.", "English"),
        ("My mother is cutting some vegetables and meat.", "English"),
        ("The cut on his left hand healed well.", "English"),
        ("He is a traditional cutter of timber.", "English"),
        ("Kukatwa kwa miti kunaharibu mazingira.", "Swahili"),
        ("Nywele zake kukatwa kulimfurahisha.", "Swahili"),
        ("Desturi ya kukata miti imeleta ukame.", "Swahili"),
        ("Wazee walisema cutting trees ni vibaya.", "Swahili"),
    ],
)
def test_everyday_cutting_is_not_fgm(text, language):
    result = analyse(text, language)
    assert result["prediction_label"] == "None"
    assert not [m for m in result["detected_markers"] if m["category"] == "FGM"]
    assert result["discourse_stance"] == "Needs review"  # a person still looks at it
    assert "everyday use" in result["cultural_context_notes"]


@pytest.mark.parametrize(
    "text, language",
    [
        ("The cutting of girls still happens here.", "English"),
        ("Cutting is our tradition.", "English"),
        ("They are cutting young girls and trees are planted.", "English"),
        ("Cutting girls under the trees is done at dawn.", "English"),
        ("She bled after the cut.", "English"),
        ("The cut on her thigh was made by the old woman.", "English"),
        ("After cutting, her hair was shaved.", "English"),
        ("Cutting trees is allowed, but cutting at the ceremony is not.", "English"),
        ("They sat under the tree cutting was discussed.", "English"),
        ("They spoke of cutting and trees.", "English"),
        ("Chini ya miti kukatwa kulifanyika.", "Swahili"),
        ("Msichana alilazimishwa kukatwa usiku.", "Swahili"),
        ("Wasichana walikimbilia miti ili wasilazimishwe kukatwa.", "Swahili"),
        ("Desturi ya kukata wasichana inaendelea.", "Swahili"),
    ],
)
def test_the_guards_do_not_hide_fgm(text, language):
    result = analyse(text, language)
    assert result["prediction_label"] == "FGM"
    assert result["discourse_stance"] == "Needs review"


def test_an_everyday_word_does_not_weaken_other_signs():
    text = "They went cutting grass while the girls faced female circumcision."
    result = analyse(text)
    assert result["prediction_label"] == "FGM"
    assert [m["term"] for m in result["detected_markers"]] == ["female circumcision"]


def test_nothing_is_called_perpetuating():
    for text in ("Cutting trees.", "Cutting must go on.", "Stop FGM and protect girls.", "It rained."):
        assert "Perpetuating" not in analyse(text)["discourse_stance"]


@pytest.mark.parametrize(
    "text, language",
    [
        ("Hapa ni mahali pazuri pa kuishi.", "Swahili"),
        ("Tulikutana mahali pale karibu na mto.", "Swahili"),
        ("Mahali petu kuna maji safi.", "Swahili"),
        ("Unaweza kulipa mahali popote mjini.", "Swahili"),
        ("Alilipa mahali pa kulala.", "Swahili"),
        ("Ng'ombe wa mahali hapa wana afya njema.", "Swahili"),
        ("Walitoa maji mahali pengine.", "Swahili"),
        ("Mahali palipolipwa kodi ni hapa.", "Swahili"),
        ("MAHALI\npa mkutano ni shuleni.", "Swahili"),
        ("We met at a place called mahali pazuri.", "English"),
    ],
)
def test_mahali_as_place_is_not_child_marriage(text, language):
    result = analyse(text, language)
    assert "mahali" not in [m["term"] for m in result["detected_markers"]]
    assert result["prediction_label"] == "None"
    assert result["discourse_stance"] == "Neutral / Descriptive"


@pytest.mark.parametrize(
    "text, term",
    [
        ("Familia ilipokea mahari ya ng'ombe kumi.", "mahari"),
        ("Mahari ililipwa kabla hajamaliza shule.", "mahari"),
        ("Walikutana mahali pale kujadili mahari.", "mahari"),
        # Written with an l, as in the app's own sample texts.
        ("Aliacha shule baada ya mahali kulipwa.", "mahali"),
        ("Mahali ililipwa na mzee huyo.", "mahali"),
        ("Walipata ng'ombe wa mahali kutokana na ukame.", "mahali"),
        ("Walipata ng\u2019ombe kumi wa mahali.", "mahali"),
        ("Mzee alilipa mahali kwa msichana huyo.", "mahali"),
        ("Baba yake alidai mahali.", "mahali"),
        ("Aliozwa mahali pa mbali; ndoa za utotoni zinaendelea.", "ndoa za utotoni"),
        ("Mahali petu wasichana wanalazimishwa kuolewa mapema.", "kuolewa mapema"),
        ("Alipelekwa mahali pa siri kuozwa.", "kuozwa"),
    ],
)
def test_bride_price_and_child_marriage_still_count(text, term):
    result = analyse(text, "Swahili")
    assert result["prediction_label"] == "Child marriage"
    assert [m["term"] for m in result["detected_markers"]] == [term]
    assert result["discourse_stance"] == "Needs review"


def test_mahali_does_not_hide_fgm():
    result = analyse("Ukeketaji ulifanyika mahali pa siri.", "Swahili")
    assert result["prediction_label"] == "FGM"
    assert [m["term"] for m in result["detected_markers"]] == ["ukeketaji"]


def test_a_good_language_does_not_hide_a_bad_one():
    scores = classifier_engine.metrics_by_language(
        ["FGM", "None", "FGM", "None"], ["FGM", "None", "None", "None"], ["Swahili", "Swahili", "Maa", "Maa"])
    assert {name: (x["stories"], x["accuracy"]) for name, x in scores.items()} == {
        "Swahili": (2, 1.0), "Maa": (2, 0.5)}

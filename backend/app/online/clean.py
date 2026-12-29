"""What is taken out of a public text before it is stored, and which texts are not stored at all."""

import html
import re
from typing import Optional

MAX_CHARS = 2_000
MIN_CHARS = 10

_REMOVE = [
    (re.compile(r"<[^>]{1,500}>"), " "),
    (re.compile(r"(?:https?://|www\.)\S+", re.I), "[link]"),
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "[email]"),
    (re.compile(r"(?<!\w)@[\w.\-]{2,}"), "[user]"),
    (re.compile(r"(?<!\w)\+?\d(?:[\s().-]?\d){8,14}(?!\w)"), "[number]"),
]
# "I am 14", "I'm fifteen", "nina miaka 14", "niko na miaka 14"
_WORDS = "eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen"
_CHILD = re.compile(
    rf"\b(?:i\s*am|i['’]?m|am)\s+(?:only\s+|just\s+)?(?:[89]|1[0-7]|{_WORDS})\b(?!\s*(?:%|percent|times|weeks|months|days|years\s+(?:married|into)))"
    r"|\b(?:nina|niko\s+na)\s+(?:umri\s+wa\s+)?miaka\s+(?:[89]|1[0-7])\b",
    re.I,
)
_SWAHILI = set(
    "na ya wa kwa ni za la katika hii hiyo huyu wao yao kama lakini sana watoto mtoto wasichana msichana"
    " ukeketaji ndoa mapema hapana sio si tu pia bado kila watu mtu yangu yetu wetu serikali elimu kuwa"
    " hawa wazazi shule mila tohara miaka".split()
)
_ENGLISH = set(
    "the and of to in is are for on with this that was it be have has not from they their our we you i"
    " girls girl children marriage school should who by an a".split()
)


def clean(text: str) -> str:
    """Without links, addresses, user names and phone numbers. Names in a sentence remain: only a
    person can find those."""
    text = html.unescape(html.unescape(text or "")).replace("\0", "")
    for pattern, replacement in _REMOVE:
        text = pattern.sub(replacement, text)
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= MAX_CHARS else text[: MAX_CHARS - 1] + "…"


def seems_to_be_a_child(text: str) -> bool:
    """Whether the writer gives an age under 18. Catches only plain sentences."""
    return bool(_CHILD.search(text))


def guess_language(text: str) -> str:
    """English, Swahili or Unknown, by common words. Maa is not recognised."""
    words = re.findall(r"[a-z]+", text.lower())
    swahili, english = (sum(w in known for w in words) for known in (_SWAHILI, _ENGLISH))
    if swahili == english:
        return "Unknown"
    return "Swahili" if swahili > english else "English"


def surely_swahili(text: str) -> bool:
    """One word is not enough: "na" is also Dutch, for example."""
    words = set(re.findall(r"[a-z]+", text.lower()))
    return guess_language(text) == "Swahili" and len(words & _SWAHILI) >= 2


def usable(text: str) -> Optional[str]:
    """Why a cleaned text is not stored, or None if it can be."""
    if len(re.sub(r"\[\w+\]", "", text).strip()) < MIN_CHARS:
        return "too_short"
    if seems_to_be_a_child(text):
        return "maybe_child"
    return None

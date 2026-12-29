"""The topics that are searched online, how to notice them in a text, and places named in the news."""

import re
from typing import Dict, List

# What is sent to a source: only these fixed words, never a story or something a user typed.
SEARCH: Dict[str, List[str]] = {
    "fgm": ["female genital mutilation", "FGM", "ukeketaji"],
    "child_marriage": ["child marriage", "ndoa za mapema"],
    "gbv": ["gender based violence", "femicide", "ukatili wa kijinsia"],
}
# On Mastodon, posts are found by hashtag.
HASHTAGS: Dict[str, List[str]] = {
    "fgm": ["fgm", "endfgm", "ukeketaji"],
    "child_marriage": ["childmarriage", "endchildmarriage"],
    "gbv": ["gbv", "femicide", "endgbv"],
}
LABEL = {"fgm": "FGM", "child_marriage": "Child marriage", "gbv": "GBV"}

# Without a word boundary at the start where hashtags such as #EndFGM join words.
_WORDS = {
    "fgm": r"fgm(?:/?c)?\b|\bfemale (?:genital (?:mutilation|cutting)|circumcision|cut\b)|\w*keket(?:aji|wa|wi)\w*"
           r"|\btohara (?:ya|kwa) wasichana",
    "child_marriage": r"\b(?:child|early|forced|underage)[ -]?(?:and (?:early|forced) )?marriages?\b|\bchild brides?\b"
                      r"|\bmarried off\b|childmarriage\b|\bndoa za (?:mapema|utotoni|watoto|lazima)",
    "gbv": r"s?gbv\b|\bgender[ -]?based (?:violence|abuse)|\b(?:domestic|sexual|intimate partner) (?:violence|abuse|assault)"
           r"|femicides?\b|\brap(?:e|ed|ist|ists)\b|\bdefil(?:e|ed|ement|er)\b|\bviolence against (?:women|girls)"
           r"|\b(?:ukatili|unyanyasaji|dhuluma|dhulma) (?:wa|za|ya) (?:ki)?(?:jinsia|kijinsia|ngono|kingono|nyumbani)"
           r"|\b(?:ubakaji|unajisi|kunajisi|kubakwa)\b|\bmauaji ya wanawake",
}
_PATTERNS = {topic: re.compile(words, re.I) for topic, words in _WORDS.items()}

COUNTIES = [
    "Baringo", "Bomet", "Bungoma", "Busia", "Elgeyo Marakwet", "Embu", "Garissa", "Homa Bay", "Isiolo",
    "Kajiado", "Kakamega", "Kericho", "Kiambu", "Kilifi", "Kirinyaga", "Kisii", "Kisumu", "Kitui", "Kwale",
    "Laikipia", "Lamu", "Machakos", "Makueni", "Mandera", "Marsabit", "Meru", "Migori", "Mombasa",
    "Murang'a", "Nairobi", "Nakuru", "Nandi", "Narok", "Nyamira", "Nyandarua", "Nyeri", "Samburu", "Siaya",
    "Taita Taveta", "Tana River", "Tharaka Nithi", "Trans Nzoia", "Turkana", "Uasin Gishu", "Vihiga",
    "Wajir", "West Pokot",
]
_COUNTY = {
    name: re.compile(rf"\b{name.replace(' ', '[ -]').replace(chr(39), '[’‘' + chr(39) + ']?')}\b", re.I)
    for name in COUNTIES
}


def topics_in(text: str) -> List[str]:
    return [topic for topic, pattern in _PATTERNS.items() if pattern.search(text)]


def words_in(text: str) -> List[str]:
    """The words that topics_in() noticed."""
    return sorted({m.group().lower() for p in _PATTERNS.values() for m in p.finditer(text)})


def counties_in(text: str) -> List[str]:
    """Counties named in the text. A name is not proof that something happened there."""
    return [name for name, pattern in _COUNTY.items() if pattern.search(text)]


def about_kenya(text: str) -> bool:
    return bool(re.search(r"kenya", text, re.I)) or bool(counties_in(text))

"""
Everyday uses of words that otherwise point to FGM: "cutting trees", "nywele zimekatwa".

Each match is judged on its own, by what is being cut. The words between "cutting" and that object
must all be harmless fillers, so "cutting girls and trees" still counts. When in doubt a match
counts: a missed warning is worse than one too many.
"""

import re

_ENGLISH_OBJECTS = r"""
    trees? timber wood firewood logs? branch(?:es)? bush(?:es)? shrubs? hedges? grass fodder hay
    crops? maize wheat barley napier sugarcane vegetables? onions? tomato(?:es)? cabbages? fruits?
    meat beef cake bread hair fingernails? nails? cloth fabric leather papers? ropes? wires?
    metal stones? bricks? ribbon costs? expenses budgets? corners
""".split()
_ENGLISH_FILLERS = r"""
    up down off out back of the a an some any all more many most our their his her my your its these
    those this that old big small tall short long dry dead young fresh green wet few
""".split()
# "The cut on her arm" is an injury. Thighs and the like are left out on purpose.
_INJURED = "arms? legs? hands? foot feet fingers? toes? knees? elbows? forehead head face chin".split()

_SWAHILI_OBJECTS = """
    miti mti misitu msitu mbao magogo gogo matawi tawi kuni nyasi majani nywele kucha nyama mkate
    keki mboga vitunguu mahindi miwa mazao kitambaa vitambaa nguo karatasi kamba waya mawe umeme
    mshahara mishahara gharama bajeti
""".split()
_SWAHILI_FILLERS = """
    kwa ya za la wa cha vya hii hizi hiyo hizo huu ile zile yote zote yake zake yao zao yetu zetu
    yangu zangu ilianza imeanza inaendelea ndefu fupi kubwa kavu
""".split()


def _any(words):
    return "(?:" + "|".join(words) + ")"


_EN, _EN_FILL = _any(_ENGLISH_OBJECTS), _any(_ENGLISH_FILLERS)
_SW, _SW_FILL = _any(_SWAHILI_OBJECTS), _any(_SWAHILI_FILLERS)

_flags = re.IGNORECASE
_EN_AFTER = re.compile(rf"(?:\s+{_EN_FILL}){{0,4}}\s+{_EN}(?!\w)", _flags)
# "Tree cutting", but not "under the tree cutting began".
_EN_BEFORE = re.compile(rf"(?<!the\s)(?<!\w){_EN}[\s-]+$", _flags)
_EN_INJURY = re.compile(rf"\s+(?:on|in|to)\s+(?:the|his|her|my|your|their|a)\s+(?:left\s+|right\s+)?{_any(_INJURED)}(?!\w)", _flags)
_SW_AFTER = re.compile(rf"(?:\s+{_SW_FILL}){{0,3}}\s+{_SW}(?!\w)", _flags)
_SW_BEFORE = re.compile(rf"(?<!chini\sya\s)(?<!\w){_SW}(?:\s+{_SW_FILL}){{0,3}}\s+$", _flags)

# For each word: patterns for the text right after it, and for the text right before it.
_RULES = {
    "cutting": ([_EN_AFTER], [_EN_BEFORE]),
    "the cut": ([_EN_AFTER, _EN_INJURY], []),
    "traditional cutter": ([_EN_AFTER], []),
    "kukatwa": ([_SW_AFTER], [_SW_BEFORE]),
    "desturi ya kukata": ([_SW_AFTER], []),
}
_NEARBY = 80  # characters


def is_everyday_use(term: str, text: str, start: int, end: int) -> bool:
    """Whether text[start:end], a match of the lexicon term, is about something harmless."""
    after, before = _RULES.get(term.lower(), ((), ()))
    return any(p.match(text, end) for p in after) or any(
        p.search(text[max(0, start - _NEARBY):start]) for p in before
    )

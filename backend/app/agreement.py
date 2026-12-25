"""How often two reviewers, who did not know of each other, answered the same."""

from collections import Counter
from typing import Any, Dict, List, Optional, Sequence, Tuple


def kappa(pairs: Sequence[Tuple[str, str]]) -> Optional[float]:
    """
    Cohen's Kappa, or None where it is not defined: without pairs, or if everybody always gave the
    same single answer, which says nothing about agreement beyond chance.
    """
    n = len(pairs)
    if not n:
        return None
    first, second = (Counter(side) for side in zip(*pairs))
    by_chance = sum(first[answer] * second[answer] for answer in first) / n**2
    if by_chance == 1:
        return None
    observed = sum(a == b for a, b in pairs) / n
    return round((observed - by_chance) / (1 - by_chance), 4)


def summarize(rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    """`rows` have the answers label_1, stance_1, label_2 and stance_2."""
    labels = [(r["label_1"], r["label_2"]) for r in rows]
    stances = [(r["stance_1"], r["stance_2"]) for r in rows]
    return {
        "stories": len(rows),
        "same_label": sum(a == b for a, b in labels),
        "same_stance": sum(a == b for a, b in stances),
        "label_kappa": kappa(labels),
        "stance_kappa": kappa(stances),
    }

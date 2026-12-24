"""
Translates the same sentences with each way of starting Maa output, for a Maa speaker to compare:

    python -m scripts.compare_maa_start ["An English sentence." ...]

Why this is an open question is explained at MAA_TOKEN in app/nlp/translator.py. Loads the whole model
(about 4 GB of memory), so it stops if the computer does not have 6 GB free.
"""

import sys

from app.nlp.translator import MAA_STARTS, MaaTranslator

NEEDED_GB = 6
SENTENCES = [
    "Girls have the right to go to school.",
    "Our community protects its daughters.",
    "The elders met under the tree yesterday.",
]


def free_gb() -> float:
    with open("/proc/meminfo") as f:
        available = next(line for line in f if line.startswith("MemAvailable"))
    return int(available.split()[1]) / 1024**2


def main() -> None:
    if free_gb() < NEEDED_GB:
        sys.exit(f"Only {free_gb():.1f} GB of memory is free, but this needs {NEEDED_GB} GB.")
    translator = MaaTranslator()
    for sentence in sys.argv[1:] or SENTENCES:
        print(f"\n{sentence}")
        for translator.maa_start in MAA_STARTS:
            text = translator.translate(sentence, "maa")["translated_text"]
            print(f"  {translator.maa_start:9} {text}")


if __name__ == "__main__":
    main()

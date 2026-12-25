#!/usr/bin/env python3
"""
Compares Whisper small and Paza Whisper turbo on your own Kiswahili recordings, on this computer:

    backend/venv/bin/python scripts/compare_stt_sw.py stt-clips

Only use made-up recordings, or ones whose speaker agreed to this test. Nothing is sent anywhere.
"stt-clips/" is ignored by git; delete it when you are done.

For each recording (.wav, .mp3 or .m4a) write what was really said into a text file of the same name,
e.g. clip1.m4a and clip1.txt. A recording without one is only timed.

  WER   word error rate: wrong, missing and added words per 100 spoken words. Lower is better; it can
        be above 100. Capital letters and punctuation do not count. Numbers do: write them as spoken.
  time  seconds of work per second of recording. Below 1 is faster than the recording itself.

Each model runs in a process of its own, one after the other, so they are never in memory together.
What the models wrote is shown only with --show, because it repeats what someone said.
"""

import argparse
import json
import os
import re
import resource
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent / "backend"
AUDIO = {".wav", ".mp3", ".m4a"}
# Free memory each one needs, with some room for the rest of the computer.
MODELS = {"whisper-small": 1.2, "paza-whisper-turbo": 2.0}


def words(text: str) -> list[str]:
    """Without capitals and punctuation, but with the apostrophe of ng'ombe."""
    text = unicodedata.normalize("NFKC", text).lower().replace("\u2019", "'").replace("\u2018", "'")
    return [w for w in (w.strip("'") for w in re.findall(r"[\w']+", text)) if w]


def word_errors(said: list[str], heard: list[str]) -> int:
    """The fewest words to change, remove or add to get from one to the other."""
    row = list(range(len(heard) + 1))
    for i, a in enumerate(said, 1):
        before, row[0] = row[0], i
        for j, b in enumerate(heard, 1):
            before, row[j] = row[j], min(before + (a != b), row[j] + 1, row[j - 1] + 1)
    return row[-1]


def free_memory_gb() -> float:
    with open("/proc/meminfo") as f:
        available = next(line for line in f if line.startswith("MemAvailable"))
    return int(available.split()[1]) / 1024**2


def run_model(clips: list[str]) -> None:
    """In the process of one model: a line of JSON for loading, for each clip, and at the end."""
    sys.path.insert(0, str(BACKEND))
    from app.routers import transcribe

    start = time.perf_counter()
    try:
        transcribe._load_model()
    except transcribe.SpeechUnavailable as exc:
        return print(json.dumps({"unavailable": str(exc)}), flush=True)
    print(json.dumps({"load": time.perf_counter() - start}), flush=True)
    for clip in clips:
        try:
            audio = Path(clip).read_bytes()
            seconds = len(transcribe._read_audio(audio)) / 16000
            start = time.perf_counter()
            text = transcribe._transcribe_sync(audio, "sw")
        except transcribe.InvalidAudio as exc:
            print(json.dumps({"clip": clip, "error": str(exc)}), flush=True)
            continue
        took = time.perf_counter() - start
        print(json.dumps({"clip": clip, "seconds": seconds, "took": took, "text": text}), flush=True)
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
    print(json.dumps({"peak_mb": peak}), flush=True)


def compare(model: str, clips: list[Path], show: bool) -> dict | None:
    """Prints the results of one model and returns its totals, or None if it could not run."""
    print(f"\n{model}")
    if free_memory_gb() < MODELS[model]:
        print(f"  Skipped: it needs {MODELS[model]} GB of free memory, and only {free_memory_gb():.1f} GB are free.")
        return None
    total = {"errors": 0, "words": 0, "seconds": 0.0, "took": 0.0, "load": 0.0, "peak_mb": 0.0}
    child = subprocess.Popen(
        [sys.executable, __file__, "--run-model", *map(str, clips)],
        env={**os.environ, "STT_MODEL": model}, stdout=subprocess.PIPE, text=True,
    )
    with child:
        for line in child.stdout:
            result = json.loads(line)
            if "unavailable" in result:
                print(f"  Skipped: {result['unavailable']}")
                return None
            if "clip" not in result:
                total.update(result)
                continue
            clip = Path(result["clip"])
            if "error" in result:
                print(f"  {clip.name}: {result['error']}")
                continue
            reference = clip.with_suffix(".txt")
            said = words(reference.read_text(encoding="utf-8")) if reference.is_file() else []
            wer = "WER    –"
            if said:
                errors = word_errors(said, words(result["text"]))
                total["errors"] += errors
                total["words"] += len(said)
                wer = f"WER {100 * errors / len(said):4.0f} %"
            total["seconds"] += result["seconds"]
            total["took"] += result["took"]
            print(f"  {wer}  {result['took']:6.1f} s for {result['seconds']:5.1f} s  {clip.name}", flush=True)
            if show:
                print(f"      {result['text']}")
    if child.returncode or not total["peak_mb"] or not total["seconds"]:
        print("  This model did not finish, so it has no result.")
        return None
    return total


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path, help="folder with the recordings and their .txt files")
    parser.add_argument("--model", choices=MODELS, help="only this one")
    parser.add_argument("--show", action="store_true", help="also show what each model wrote")
    args = parser.parse_args()
    if not args.folder.is_dir():
        parser.error(f"{args.folder} is not a folder.")
    clips = sorted(p.resolve() for p in args.folder.iterdir() if p.suffix.lower() in AUDIO)
    if not clips:
        parser.error(f"{args.folder} has no .wav, .mp3 or .m4a files.")
    missing = sum(not c.with_suffix(".txt").is_file() for c in clips)
    print(f"{len(clips)} recordings" + (f", {missing} of them without a .txt file" if missing else ""))

    results = {m: compare(m, clips, args.show) for m in ([args.model] if args.model else MODELS)}
    print(f"\n{'':20}{'WER':>8}{'time':>8}{'memory':>10}{'loading':>10}")
    for model, r in results.items():
        if r is None:
            print(f"{model:20}  no result")
            continue
        wer = f"{100 * r['errors'] / r['words']:.0f} %" if r["words"] else "–"
        print(f"{model:20}{wer:>8}{r['took'] / r['seconds']:>8.2f}{r['peak_mb']:>7.0f} MB{r['load']:>8.1f} s")
    return 0 if all(results.values()) else 1


if __name__ == "__main__":
    if sys.argv[1:2] == ["--run-model"]:
        run_model(sys.argv[2:])
    else:
        sys.exit(main())

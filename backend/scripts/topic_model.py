"""
Trains and tests a model that says what a story is about (FGM, child marriage, other, none).

    python -m scripts.topic_model check    stories.json [--holdout-org NAME]
    python -m scripts.topic_model train    stories.json [--holdout-org NAME] [--output FOLDER]
    python -m scripts.topic_model evaluate stories.json [--holdout-org NAME] [--model FOLDER]
    python -m scripts.topic_model crossvalidate stories.json [--holdout-org NAME] [--folds 5]

stories.json is the JSON download from the Stories page. It contains what people said: keep it on an
encrypted disk, never upload it to a service that the ethics approval does not name, and delete it
afterwards. This script prints and saves numbers only. The model itself can repeat words from the
stories it learned from, so treat it like them.

Used are field stories whose topic a reviewer has decided. Never used: demo data, generated samples,
tests, unverified records, and answers of "Not sure".

- Stories of a --holdout-org (repeatable) are never learned from. They are the external test.
- The others are divided by their text: 70 % to learn, 15 % to choose the best round, 15 % to test.
  A story stays in its part when more are added, and the same text is never in two parts.
- `crossvalidate` ignores that division. It trains one model per fold, tests each on stories it has
  not seen, and keeps none of them. The result is steadier when there are few stories.

Training needs a GPU to finish in reasonable time. `check` only counts and needs nothing.
"""

import argparse
import hashlib
import json
import os
import random
import re
import statistics
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, NamedTuple, Optional

from app.nlp.classifier import classifier_engine
from app.nlp.topic_model import LABELS, MAX_TOKENS, MODEL_DIR, REPORT, TopicModel, keyword_labels

# Knows Swahili and English, but not Maa. mBERT, for a comparison: google-bert/bert-base-multilingual-cased
BASE_MODEL = "Davlan/afro-xlmr-base"
BASE_REVISION = "25f27299c247a6b73a767bd82d12444138b19337"
TARGET_F1 = 0.75
SEED = 20261225
# Per label. With fewer, neither the training nor the result means anything.
MIN_LEARN, MIN_TEST = 20, 5


class Story(NamedTuple):
    text: str
    language: str
    label: str


def _normal(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.lower()))


def _part(text: str) -> str:
    number = int(hashlib.sha256(_normal(text).encode()).hexdigest(), 16) % 100
    return "learn" if number < 70 else "choose" if number < 85 else "test"


def read_stories(path: Path, holdout_orgs: List[str]) -> Dict[str, List[Story]]:
    try:
        records = json.loads(path.read_text(encoding="utf-8"))
        usable = [
            r for r in records
            if r["origin"] == "field" and not r["is_synthetic"] and r["consent_given"]
            and r["review_label"] in LABELS and not r["source_org"].startswith("DEMO_SEED")
        ]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        # Without the message, which could quote the file.
        raise SystemExit(f"{path} is not a JSON download from the Stories page ({type(exc).__name__}).")
    wanted = {name.strip().lower() for name in holdout_orgs}
    orgs = {r["source_org"].strip().lower() for r in usable}
    if wanted - orgs:
        raise SystemExit(f"No usable stories of: {', '.join(sorted(wanted - orgs))}. Check the spelling.")

    parts: Dict[str, List[Story]] = {"learn": [], "choose": [], "test": [], "external": []}
    external = {_normal(r["narrative"]) for r in usable if r["source_org"].strip().lower() in wanted}
    for r in usable:
        story = Story(r["narrative"], r["language"], r["review_label"])
        if r["source_org"].strip().lower() in wanted:
            parts["external"].append(story)
        elif _normal(story.text) not in external:
            parts[_part(story.text)].append(story)
    print(f"{len(records)} stories in the file, {sum(map(len, parts.values()))} can be used.")
    return parts


def problems(parts: Dict[str, List[Story]]) -> List[str]:
    found = []
    for name, least in (("learn", MIN_LEARN), ("choose", MIN_TEST), ("test", MIN_TEST)):
        counts = Counter(s.label for s in parts[name])
        found += [
            f"{name}: {counts[label]} stories about {label}, at least {least} are needed"
            for label in LABELS if counts[label] < least
        ]
    return found


def print_counts(parts: Dict[str, List[Story]]) -> None:
    print(f"\n{'':<16}" + "".join(f"{name:>10}" for name in parts))
    for key in ("label", "language"):
        for value in sorted({getattr(s, key) for part in parts.values() for s in part}):
            print(f"{value:<16}" + "".join(
                f"{sum(getattr(s, key) == value for s in part):>10}" for part in parts.values()
            ))
    print(f"{'All':<16}" + "".join(f"{len(part):>10}" for part in parts.values()) + "\n")


# --- Testing -----------------------------------------------------------------------------------


def _range(truth: List[str], guesses: List[str]) -> List[float]:
    """Where the macro F1 would lie in 95 of 100 other samples of this size."""
    rng, n = random.Random(SEED), len(truth)
    scores = []
    for _ in range(500):
        rows = rng.choices(range(n), k=n)
        scores.append(classifier_engine.compute_validation_metrics(
            [truth[i] for i in rows], [guesses[i] for i in rows])["macro_f1"])
    scores.sort()
    return [scores[12], scores[487]]


def guess_labels(model: TopicModel, stories: List[Story]) -> List[str]:
    """The model's answers. As in the app, the keywords answer for stories that are too long."""
    keywords = keyword_labels([s.text for s in stories], [s.language for s in stories])
    guesses = [model.predict(s.text) for s in stories]
    return [max(g, key=g.get) if g else word for g, word in zip(guesses, keywords)]


def _scores(stories: List[Story], guesses: List[str]) -> Dict[str, Any]:
    truth = [s.label for s in stories]
    all_scores = classifier_engine.compute_validation_metrics(truth, guesses)
    return {
        **{k: all_scores[k] for k in ("accuracy", "macro_f1", "cohens_kappa", "per_class", "confusion_matrix")},
        "macro_f1_95_percent": _range(truth, guesses),
        "by_language": classifier_engine.metrics_by_language(truth, guesses, [s.language for s in stories]),
    }


def evaluate(model: TopicModel, stories: List[Story]) -> Dict[str, Any]:
    """The model, exactly as the app uses it, next to the keywords alone. Also measures the speed."""
    keywords = keyword_labels([s.text for s in stories], [s.language for s in stories])
    model.predict(stories[0].text)  # the first one is slower
    guesses, tokens, too_long, start = [], 0, 0, time.perf_counter()
    for story, by_keywords in zip(stories, keywords):
        guess = model.predict(story.text)
        guesses.append(max(guess, key=guess.get) if guess else by_keywords)
        too_long += guess is None
    seconds = time.perf_counter() - start
    for story in stories:
        length = len(model.tokenizer(story.text, verbose=False)["input_ids"])
        tokens += length if length <= MAX_TOKENS else 0
    return {
        "stories": len(stories),
        "labels_without_stories": [x for x in LABELS if x not in {s.label for s in stories}],
        "too_long_for_the_model": too_long,
        "model": _scores(stories, guesses),
        "keywords": _scores(stories, keywords),
        "speed": {
            "tokens_per_second": round(tokens / seconds, 1),
            "stories_per_second": round(len(stories) / seconds, 2),
            "device": str(model.model.device),
        },
    }


def print_result(name: str, result: Dict[str, Any]) -> None:
    print(f"\n{name}: {result['stories']} stories")
    for who in ("model", "keywords"):
        r = result[who]
        low, high = r["macro_f1_95_percent"]
        print(f"  {who:<9} macro F1 {r['macro_f1']:.2f} (likely {low:.2f} to {high:.2f}),"
              f" kappa {r['cohens_kappa']:.2f}, accuracy {r['accuracy']:.2f}")
    for language, r in result["model"]["by_language"].items():
        print(f"  model, {language}: macro F1 {r['macro_f1']:.2f} from {r['stories']} stories")
    if result["labels_without_stories"]:
        print(f"  No stories about: {', '.join(result['labels_without_stories'])}. They count as F1 = 0.")
    speed = result["speed"]
    print(f"  Speed: {speed['tokens_per_second']} tokens per second on {speed['device']}")


# --- Training ----------------------------------------------------------------------------------


def fit(parts: Dict[str, List[Story]], args: argparse.Namespace) -> TopicModel:
    import torch
    from transformers import (
        AutoModelForSequenceClassification, AutoTokenizer, get_linear_schedule_with_warmup,
    )

    random.seed(SEED)
    torch.manual_seed(SEED)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    if device == "cpu":
        print("There is no GPU, so this can take many hours.")
    revision = args.revision or (BASE_REVISION if args.base_model == BASE_MODEL else None)
    tokenizer = AutoTokenizer.from_pretrained(args.base_model, revision=revision)
    model = AutoModelForSequenceClassification.from_pretrained(
        args.base_model, revision=revision, num_labels=len(LABELS),
        id2label=dict(enumerate(LABELS)), label2id={x: i for i, x in enumerate(LABELS)},
    ).to(device)

    # Rare labels count for more, so that the model does not just learn the most common one.
    counts = Counter(s.label for s in parts["learn"])
    total = len(parts["learn"])
    weights = torch.tensor(
        [total / (len(LABELS) * counts[x]) if counts[x] else 0.0 for x in LABELS], device=device
    )
    loss_of = torch.nn.CrossEntropyLoss(weight=weights)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.learning_rate, weight_decay=0.01)
    steps = args.epochs * -(-total // args.batch_size)
    schedule = get_linear_schedule_with_warmup(optimizer, steps // 10, steps)

    best, best_f1, without_progress = None, -1.0, 0
    for epoch in range(1, args.epochs + 1):
        model.train()
        order = random.sample(parts["learn"], total)
        losses = []
        for i in range(0, total, args.batch_size):
            batch = order[i:i + args.batch_size]
            encoded = tokenizer(
                [s.text for s in batch], padding=True, truncation=True, max_length=MAX_TOKENS,
                return_tensors="pt",
            ).to(device)
            loss = loss_of(model(**encoded).logits,
                           torch.tensor([LABELS.index(s.label) for s in batch], device=device))
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            schedule.step()
            optimizer.zero_grad()
            losses.append(loss.item())
        guesses = guess_labels(TopicModel(model, tokenizer), parts["choose"])
        f1 = classifier_engine.compute_validation_metrics(
            [s.label for s in parts["choose"]], guesses)["macro_f1"]
        print(f"Round {epoch}: loss {sum(losses) / len(losses):.3f}, macro F1 {f1:.2f}", flush=True)
        if f1 > best_f1:
            best = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            best_f1, without_progress = f1, 0
        else:
            without_progress += 1
            if without_progress == args.patience:
                break
    model.load_state_dict(best)
    return TopicModel(model, tokenizer)


def train(parts: Dict[str, List[Story]], args: argparse.Namespace) -> None:
    if args.output.exists():
        raise SystemExit(f"{args.output} exists already. Move it away, or choose another --output.")
    found = problems(parts)
    if found and not args.try_out:
        raise SystemExit("Not enough reviewed stories yet:\n  " + "\n  ".join(found))
    if not all(parts[name] for name in ("learn", "choose", "test")):
        raise SystemExit("Even trying it out needs stories in all three parts.")

    model = fit(parts, args)
    results = {name: evaluate(model, parts[name]) for name in ("test", "external") if parts[name]}
    test = results["test"]
    better = test["model"]["macro_f1"] > test["keywords"]["macro_f1"]
    report = {
        "usable": better and not found,
        "target_met": not found and test["model"]["macro_f1"] >= TARGET_F1,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "base_model": args.base_model,
        "stories": {name: len(part) for name, part in parts.items()},
        "problems": found,
        "results": results,
    }
    os.umask(0o077)
    unfinished = args.output.with_name(args.output.name + ".unfinished")
    unfinished.mkdir(parents=True, exist_ok=True)
    model.model.save_pretrained(unfinished)
    model.tokenizer.save_pretrained(unfinished)
    (unfinished / REPORT).write_text(json.dumps(report, indent=2), encoding="utf-8")
    unfinished.rename(args.output)

    print_result("Test", test)
    if "external" in results:
        print_result("External test", results["external"])
    print(f"\nSaved in {args.output}")
    print(f"Macro F1 of {TARGET_F1} or more in the test: {'yes' if report['target_met'] else 'no'}")
    if found:
        print("Only a try-out with too few stories: the app refuses this model, and the figures mean nothing.")
    elif not better:
        print("Not better than the keywords, so the app refuses this model.")
    else:
        print("To use it, set TOPIC_CLASSIFIER=model in .env and restart.")


# --- Cross-validation --------------------------------------------------------------------------


def make_folds(stories: List[Story], k: int) -> List[List[Story]]:
    """k folds with a similar mix of topics and languages. The same text is never in two folds."""
    same_text: Dict[str, List[Story]] = {}
    for s in stories:
        same_text.setdefault(_normal(s.text), []).append(s)
    # The hash mixes the order, and gives the same folds every time.
    groups = sorted(same_text.items(), key=lambda item: (
        item[1][0].label, item[1][0].language, hashlib.sha256(item[0].encode()).hexdigest()))
    folds: List[List[Story]] = [[] for _ in range(k)]
    for i, (_, group) in enumerate(groups):
        folds[i % k] += group
    return folds


def cross_validate(parts: Dict[str, List[Story]], args: argparse.Namespace) -> None:
    """Every story is tested once, by a model that neither learned from it nor was chosen with it."""
    k = args.folds
    folds = make_folds(parts["learn"] + parts["choose"] + parts["test"], k)
    rounds = [{
        "test": folds[i],
        "choose": folds[(i + 1) % k],
        "learn": [s for j, fold in enumerate(folds) if j not in (i, (i + 1) % k) for s in fold],
    } for i in range(k)]
    found = [f"fold {i}, {problem}" for i, r in enumerate(rounds, 1) for problem in problems(r)]
    if found and not args.try_out:
        raise SystemExit("Not enough reviewed stories yet:\n  " + "\n  ".join(found))
    if not all(folds):
        raise SystemExit("Even trying it out needs stories in every fold.")

    stories: List[Story] = []
    answers: Dict[str, List[str]] = {"model": [], "keywords": []}
    f1: Dict[str, List[float]] = {"model": [], "keywords": []}
    for i, part in enumerate(rounds, 1):
        print(f"\nFold {i} of {k}: {len(part['learn'])} stories to learn from, {len(part['test'])} to test")
        test = part["test"]
        guesses = {
            "model": guess_labels(fit(part, args), test),
            "keywords": keyword_labels([s.text for s in test], [s.language for s in test]),
        }
        stories += test
        for who, labels in guesses.items():
            answers[who] += labels
            f1[who].append(classifier_engine.compute_validation_metrics(
                [s.label for s in test], labels)["macro_f1"])
        print(f"Fold {i}: macro F1 {f1['model'][-1]:.2f}, keywords {f1['keywords'][-1]:.2f}", flush=True)

    print(f"\n{k}-fold cross-validation: {len(stories)} stories, each tested once")
    for who in ("model", "keywords"):
        r = _scores(stories, answers[who])
        print(f"  {who:<9} macro F1 {statistics.mean(f1[who]):.2f} on average"
              f" (standard deviation {statistics.stdev(f1[who]):.2f} between folds)")
        print(f"  {'':<9} all folds together: macro F1 {r['macro_f1']:.2f},"
              f" kappa {r['cohens_kappa']:.2f}, accuracy {r['accuracy']:.2f}")
        for language, x in r["by_language"].items():
            print(f"  {'':<9} {language}: macro F1 {x['macro_f1']:.2f} from {x['stories']} stories")
    print("No model was saved. These figures are about the way of training, not about one model.")
    if found:
        print("Only a try-out with too few stories: the figures mean nothing.")


def main(arguments: Optional[List[str]] = None) -> None:
    parser = argparse.ArgumentParser(description="Train and test the topic model.")
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("check", "train", "evaluate", "crossvalidate"):
        sub = commands.add_parser(name)
        sub.add_argument("stories", type=Path, help="JSON download from the Stories page")
        sub.add_argument("--holdout-org", action="append", default=[], help="organisation to test with only")
        if name == "evaluate":
            sub.add_argument("--model", type=Path, default=MODEL_DIR)
        if name == "train":
            sub.add_argument("--output", type=Path, default=MODEL_DIR)
        if name == "crossvalidate":
            sub.add_argument("--folds", type=int, default=5, choices=range(3, 11), help="3 to 10")
        if name in ("train", "crossvalidate"):
            sub.add_argument("--base-model", default=BASE_MODEL)
            sub.add_argument("--revision", help="commit of the base model")
            sub.add_argument("--epochs", type=int, default=10)
            sub.add_argument("--patience", type=int, default=3, help="rounds without progress")
            sub.add_argument("--batch-size", type=int, default=16)
            sub.add_argument("--learning-rate", type=float, default=2e-5)
            sub.add_argument("--try-out", action="store_true",
                             help="also with too few stories; the figures mean nothing then")
    args = parser.parse_args(arguments)
    parts = read_stories(args.stories, args.holdout_org)
    print_counts(parts)
    if args.command == "check":
        found = problems(parts)
        print("\n".join(["Not enough yet:", *found]) if found else "Enough to train.")
    elif args.command == "train":
        train(parts, args)
    elif args.command == "crossvalidate":
        cross_validate(parts, args)
    else:
        model = TopicModel.load(args.model)
        for name, title in (("test", "Test"), ("external", "External test")):
            if parts[name]:
                print_result(title, evaluate(model, parts[name]))


if __name__ == "__main__":
    sys.exit(main())

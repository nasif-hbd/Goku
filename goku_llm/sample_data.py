"""Small synthetic datasets for trying the whole pipeline on a laptop, offline.

    python -m goku_llm sample-data --out data/sample

Writes ``text.jsonl`` (pretraining), ``chat.jsonl`` (SFT) and ``prefs.jsonl``
(DPO) built from simple facts. A ~5M-parameter model trained on them for a
few minutes learns to answer "What is the capital of Japan?". That's enough
to see every stage work before spending money on GPUs. This is not real
training data.
"""

from __future__ import annotations

import argparse
import json
import os
import random

COUNTRIES = [("France", "Paris"), ("Japan", "Tokyo"), ("Italy", "Rome"), ("Egypt", "Cairo"), ("Canada", "Ottawa"),
             ("Brazil", "Brasilia"), ("India", "New Delhi"), ("Kenya", "Nairobi"), ("Spain", "Madrid"),
             ("Germany", "Berlin"), ("Bangladesh", "Dhaka"), ("Mexico", "Mexico City"), ("Australia", "Canberra"),
             ("China", "Beijing"), ("Peru", "Lima"), ("Norway", "Oslo")]
ANIMALS = [("cat", "meow"), ("dog", "woof"), ("cow", "moo"), ("duck", "quack"), ("sheep", "baa"),
           ("lion", "roar"), ("owl", "hoot"), ("frog", "croak")]
COLORS = [("sky", "blue"), ("grass", "green"), ("snow", "white"), ("banana", "yellow"), ("coal", "black"),
          ("strawberry", "red")]


def _sentence(rng: random.Random) -> str:
    k = rng.randrange(5)
    if k == 0:
        c, cap = rng.choice(COUNTRIES)
        return rng.choice([f"The capital of {c} is {cap}.", f"{cap} is the capital of {c}."])
    if k == 1:
        a, s = rng.choice(ANIMALS)
        return f"A {a} says {s}."
    if k == 2:
        x, col = rng.choice(COLORS)
        return f"The {x} is {col}."
    if k == 3:
        a, b = rng.randint(0, 9), rng.randint(0, 9)
        return f"{a} plus {b} is {a + b}."
    n = rng.randint(1, 5)
    return "Counting: " + " ".join(str(i) for i in range(n, n + 5)) + "."


def _qa(rng: random.Random) -> tuple[str, str, str]:
    """(question, right answer, wrong answer)."""
    k = rng.randrange(4)
    if k == 0:
        (c, cap), (_, wrong) = rng.sample(COUNTRIES, 2)
        return f"What is the capital of {c}?", f"The capital of {c} is {cap}.", f"The capital of {c} is {wrong}."
    if k == 1:
        (a, s), (_, wrong) = rng.sample(ANIMALS, 2)
        return f"What does a {a} say?", f"A {a} says {s}.", f"A {a} says {wrong}."
    if k == 2:
        (x, col), (_, wrong) = rng.sample(COLORS, 2)
        return f"What color is the {x}?", f"The {x} is {col}.", f"The {x} is {wrong}."
    a, b = rng.randint(0, 9), rng.randint(0, 9)
    return f"What is {a} plus {b}?", f"{a} plus {b} is {a + b}.", f"{a} plus {b} is {a + b + rng.randint(1, 3)}."


def write_sample_data(out: str, n_text: int = 6000, n_chat: int = 3000, n_prefs: int = 1500, seed: int = 0) -> None:
    rng = random.Random(seed)
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "text.jsonl"), "w") as f:
        for _ in range(n_text):
            f.write(json.dumps({"text": " ".join(_sentence(rng) for _ in range(rng.randint(4, 12)))}) + "\n")
    with open(os.path.join(out, "chat.jsonl"), "w") as f:
        for _ in range(n_chat):
            q, a, _ = _qa(rng)
            f.write(json.dumps({"messages": [{"role": "user", "content": q},
                                             {"role": "assistant", "content": a}]}) + "\n")
    with open(os.path.join(out, "prefs.jsonl"), "w") as f:
        for _ in range(n_prefs):
            q, good, bad = _qa(rng)
            f.write(json.dumps({"prompt": q, "chosen": good, "rejected": bad}) + "\n")


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="goku_llm sample-data", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default="data/sample")
    a = ap.parse_args(argv)
    write_sample_data(a.out)
    print(f"wrote sample data to {a.out}")

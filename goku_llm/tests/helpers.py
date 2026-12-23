"""Shared test fixtures: a small synthetic multilingual corpus and a trained test tokenizer."""
import random

from goku_llm.tokenizer import GokuTokenizer, train_tokenizer

WORDS = ("the cat sat on a mat while a dog ran to the park and the sun was warm "
         "every day we learn something new about numbers like 12 and 345 "
         "def add ( a , b ) : return a + b").split()
EXTRA = ["আমি বাংলায় কথা বলি", "我喜欢学习", "héllo wörld", "emoji 🙂 ok"]


def corpus(n_docs=300, seed=0):
    rng = random.Random(seed)
    docs = []
    for i in range(n_docs):
        words = [rng.choice(WORDS) for _ in range(rng.randint(20, 80))]
        if i % 7 == 0:
            words.append(rng.choice(EXTRA))
        docs.append(" ".join(words))
    return docs


def make_tokenizer(tmp_path, vocab_size=512):
    path = str(tmp_path / "tok.json")
    train_tokenizer(iter(corpus()), vocab_size=vocab_size, out_path=path)
    return GokuTokenizer(path)

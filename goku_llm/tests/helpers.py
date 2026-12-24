"""Shared test fixtures: a small synthetic multilingual corpus, a trained test tokenizer, and local
folders that the Hugging Face `json` builder streams like datasets on the Hub."""
import json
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


def hub_folder(tmp_path, name, n_docs, files=3, seed=0, records=None):
    """A local folder that the Hugging Face `json` builder streams just like a dataset on the Hub.

    Holds ``n_docs`` text documents with a url each, or the given ``records``.
    """
    d = tmp_path / f"hub-{name}"
    d.mkdir()
    if records is None:
        docs = corpus(n_docs, seed=seed)
        records = [{"text": t, "url": f"https://example.com/{name}/{i}", "junk": "x" * 40} for i, t in enumerate(docs)]
    for f in range(files):
        with open(d / f"part{f}.jsonl", "w") as fh:
            for r in records[f::files]:
                fh.write(json.dumps(r) + "\n")
    return str(d)


def hub_source(tmp_path, name, n_docs=0, records=None, **extra):
    return {"name": name, "hf_dataset": "json", "hf_data_dir": hub_folder(tmp_path, name, n_docs, records=records),
            **extra}


def spy_on_streams(monkeypatch, module):
    """Replace ``module.iter_records`` with one that notes whether each stream it hands out gets closed.

    The streams are also held here, as the Hugging Face library holds its own: so only an explicit close ends
    one, not its last reference being dropped. Returns the list of [stream, closed] pairs.
    """
    real = module.iter_records
    streams = []

    def spy(spec, *a, **k):
        entry = [None, False]

        def stream():
            try:
                yield from real(spec, *a, **k)
            finally:
                entry[1] = True

        entry[0] = stream()
        streams.append(entry)
        return entry[0]

    monkeypatch.setattr(module, "iter_records", spy)
    return streams

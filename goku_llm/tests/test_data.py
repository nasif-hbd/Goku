import json
import os

import numpy as np
import pytest
import yaml

from goku_llm.data.conversations import IGNORE_INDEX
from goku_llm.data.loader import PretrainData, RowData
from goku_llm.data.prepare import file_sha256, load_mix, prepare_dpo, prepare_pretrain, prepare_sft
from goku_llm.data.shards import ShardWriter, TokenStream

from .helpers import corpus, hub_source, make_tokenizer, spy_on_streams


def write_stream(directory, split, arrays, shard_tokens=50):
    w = ShardWriter(str(directory), split, shard_tokens=shard_tokens)
    for a in arrays:
        w.add(np.asarray(a))
    return w.close()


def test_shards_roundtrip_across_shard_boundaries(tmp_path):
    data = np.arange(1000) % 777
    write_stream(tmp_path, "train", [data[:300], data[300:]], shard_tokens=128)
    s = TokenStream(str(tmp_path), "train")
    assert len(s) == 1000
    assert np.array_equal(s.read(120, 300), data[120:420])
    assert np.array_equal(s.read(0, 1000), data)


def make_sources(tmp_path, sizes=(5000, 3000)):
    srcs = []
    for i, n in enumerate(sizes):
        d = tmp_path / f"src{i}"
        write_stream(d, "train", [np.full(n, i + 1)], shard_tokens=1000)
        write_stream(d, "val", [np.arange(500) + 10 * i], shard_tokens=1000)
        srcs.append((f"src{i}", str(d), 1.0 / len(sizes)))
    return srcs


def loader(tmp_path, seq_len=16, gbs=8, seed=0, **kw):
    return PretrainData(make_sources(tmp_path, **kw), seq_len=seq_len, global_batch_size=gbs, seed=seed)


def test_pretrain_batches_are_shifted_windows(tmp_path):
    d = PretrainData([("a", str(_seq_source(tmp_path)), 1.0)], seq_len=16, global_batch_size=4, seed=0)
    x, y = d.next_rows(1, range(4))
    assert x.shape == (4, 16) and y.shape == (4, 16)
    assert np.array_equal(x[:, 1:], y[:, :-1])
    assert np.array_equal(y - x, np.ones_like(x))  # source is 0,1,2,... so next token = token + 1


def _seq_source(tmp_path):
    d = tmp_path / "seq"
    write_stream(d, "train", [np.arange(10_000)], shard_tokens=3000)
    write_stream(d, "val", [np.arange(100)], shard_tokens=3000)
    return d


def test_same_global_batch_for_any_gpu_count(tmp_path):
    one = loader(tmp_path)
    two_a, two_b = loader(tmp_path), loader(tmp_path)
    for step in (1, 2, 3):
        x1, _ = one.next_rows(step, range(8))
        xa, _ = two_a.next_rows(step, range(0, 4))
        xb, _ = two_b.next_rows(step, range(4, 8))
        assert np.array_equal(x1, np.concatenate([xa, xb]))


def test_no_window_repeats_within_an_epoch(tmp_path):
    d = PretrainData([("a", str(_seq_source(tmp_path)), 1.0)], seq_len=16, global_batch_size=8, seed=3)
    n_windows = (10_000 - 1) // 16
    starts = []
    for step in range(1, n_windows // 8 + 1):
        x, _ = d.next_rows(step, range(8))
        starts += list(x[:, 0])
    assert len(starts) == len(set(starts))


def test_resume_continues_identically(tmp_path):
    a = loader(tmp_path)
    for s in (1, 2):
        a.next_rows(s, range(8))
    state = json.loads(json.dumps(a.state_dict()))
    b = loader(tmp_path)
    b.load_state_dict(state)
    for s in (3, 4):
        assert np.array_equal(a.next_rows(s, range(8))[0], b.next_rows(s, range(8))[0])


def test_steps_must_be_consecutive(tmp_path):
    a = loader(tmp_path)
    with pytest.raises(ValueError):
        a.next_rows(2, range(8))


def test_mixture_weights_are_followed(tmp_path):
    srcs = make_sources(tmp_path)
    srcs = [(srcs[0][0], srcs[0][1], 0.8), (srcs[1][0], srcs[1][1], 0.2)]
    d = PretrainData(srcs, seq_len=8, global_batch_size=50, seed=1)
    firsts = np.concatenate([d.next_rows(s, range(50))[0][:, 0] for s in range(1, 41)])
    assert abs((firsts == 1).mean() - 0.8) < 0.04


def test_validation_windows_are_fixed(tmp_path):
    d = loader(tmp_path)
    v1 = d.val_rows("src1", 3)
    v2 = loader(tmp_path).val_rows("src1", 3)
    assert np.array_equal(v1[0], v2[0])
    assert v1[0][0, 0] == 10


def test_prepare_pretrain_from_local_files(tmp_path):
    tok = make_tokenizer(tmp_path)
    docs = corpus(200)
    (tmp_path / "a.jsonl").write_text("\n".join(json.dumps({"text": t}) for t in docs))
    mix = tmp_path / "mix.yaml"
    mix.write_text(f"""
sources:
  - name: local
    files: ["{tmp_path}/a.jsonl"]
    text_field: text
    weight: 1.0
    val_tokens: 500
""")
    prepare_pretrain(str(mix), tok, str(tmp_path / "out"), workers=1)
    train = TokenStream(str(tmp_path / "out" / "local"), "train")
    val = TokenStream(str(tmp_path / "out" / "local"), "val")
    total = sum(len(tok.encode(t)) + 1 for t in docs)
    assert len(train) + len(val) == total
    assert len(val) >= 500
    everything = np.concatenate([val.read(0, len(val)), train.read(0, len(train))])
    assert (everything == tok.eos_id).sum() == len(docs)
    manifest = json.loads((tmp_path / "out" / "local" / "manifest.json").read_text())
    assert manifest["tokenizer_sha256"] and manifest["train_tokens"] == len(train)
    sources = load_mix(str(mix))
    assert sources[0].name == "local"


def test_prepare_sft_packs_rows_with_document_ids(tmp_path):
    tok = make_tokenizer(tmp_path)
    convs = [{"messages": [{"role": "user", "content": f"question {i} the cat"},
                           {"role": "assistant", "content": f"answer {i} " + "sat " * (i % 9)}]} for i in range(60)]
    (tmp_path / "chat.jsonl").write_text("\n".join(json.dumps(c) for c in convs))
    mix = tmp_path / "sft.yaml"
    mix.write_text(f"""
sources:
  - name: chat
    files: ["{tmp_path}/chat.jsonl"]
    format: messages
    messages_field: messages
  - name: identity
    generator: identity
    bot_name: Goku
    count: 10
val_fraction: 0.1
""")
    info = prepare_sft(str(mix), tok, str(tmp_path / "sft"), seq_len=64, seed=0)
    assert info["train_examples"] + info["val_examples"] == 70
    rows = RowData(str(tmp_path / "sft"), "train")
    tokens, labels, docs = rows.arrays()
    assert tokens.shape[1] == 65
    trained = labels != IGNORE_INDEX
    assert np.array_equal(tokens[trained], labels[trained])
    assert (tokens == tok.im_start_id).sum() == 2 * info["train_examples"]
    # every trained token belongs to a real document, never to padding
    assert (docs[trained] >= 0).all()


def test_prepare_dpo_stores_pairs(tmp_path):
    tok = make_tokenizer(tmp_path)
    pairs = [{"chosen": [{"role": "user", "content": f"q{i}"}, {"role": "assistant", "content": "good answer"}],
              "rejected": [{"role": "user", "content": f"q{i}"}, {"role": "assistant", "content": "bad"}]}
             for i in range(12)]
    (tmp_path / "p.jsonl").write_text("\n".join(json.dumps(p) for p in pairs))
    mix = tmp_path / "dpo.yaml"
    mix.write_text(f"""
sources:
  - name: prefs
    files: ["{tmp_path}/p.jsonl"]
    format: chosen_rejected
val_fraction: 0.25
""")
    info = prepare_dpo(str(mix), tok, str(tmp_path / "dpo"), seq_len=64, seed=0)
    assert info["train_pairs"] == 9 and info["val_pairs"] == 3


def test_small_vocabularies_use_half_the_disk(tmp_path):
    w = ShardWriter(str(tmp_path), "train", shard_tokens=100, dtype=np.uint16)
    w.add(np.arange(250) * 200)
    files = w.close()
    assert all(f.endswith(".u16.bin") for f in files)
    s = TokenStream(str(tmp_path), "train")
    assert np.array_equal(s.read(0, 250), np.arange(250) * 200)
    with pytest.raises(ValueError):
        ShardWriter(str(tmp_path), "x", dtype=np.uint16).add([70000])


def test_prepare_picks_uint16_for_a_65k_vocab(tmp_path):
    from goku_llm.data.shards import dtype_for_vocab
    assert dtype_for_vocab(65536) == np.uint16 and dtype_for_vocab(65537) == np.uint32


@pytest.mark.parametrize("workers", [2, 3, 6])
def test_parallel_workers_split_a_streamed_dataset_without_overlap(tmp_path, workers):
    pytest.importorskip("datasets")
    from goku_llm.data.prepare import SourceSpec, iter_records

    d = tmp_path / "hf"
    d.mkdir()
    for f in range(4):
        (d / f"part{f}.jsonl").write_text("\n".join(json.dumps({"text": f"doc {f}-{i}"}) for i in range(5)))
    spec = SourceSpec(name="x", hf_dataset="json", hf_data_dir=str(d))
    seen = [r["text"] for w in range(workers) for r in iter_records(spec, w, workers)]
    assert sorted(seen) == sorted(f"doc {f}-{i}" for f in range(4) for i in range(5))


def test_prepare_with_several_worker_processes(tmp_path):
    tok = make_tokenizer(tmp_path)
    docs = corpus(120)
    (tmp_path / "a.jsonl").write_text("\n".join(json.dumps({"text": t}) for t in docs))
    mix = tmp_path / "mix.yaml"
    mix.write_text(f"sources:\n  - name: s\n    files: ['{tmp_path}/a.jsonl']\n    val_tokens: 300\n")
    prepare_pretrain(str(mix), tok, str(tmp_path / "out"), workers=2)
    m = json.loads((tmp_path / "out" / "s" / "manifest.json").read_text())
    assert m["docs"] == 120
    assert m["train_tokens"] + m["val_tokens"] == sum(len(tok.encode(t)) + 1 for t in docs)


def _mixed_local_files(tmp_path):
    """jsonl files of very different sizes (one empty, one without a final newline), parquet, json."""
    import random

    import pyarrow as pa
    import pyarrow.parquet as pq

    rng = random.Random(0)
    texts = []
    for f, n in enumerate([0, 1, 37, 90]):
        lines = []
        for i in range(n):
            t = f"doc {f}-{i} " + "x" * rng.randint(0, 3000)
            texts.append(t)
            lines.append(json.dumps({"text": t}))
            if i % 9 == 0:
                lines.append("")  # blank lines are skipped
        (tmp_path / f"p{f}.jsonl").write_text("\r\n".join(lines) + ("" if f == 3 else "\n"))
    ptexts = [f"parquet {i}" for i in range(50)]
    pq.write_table(pa.table({"text": ptexts}), tmp_path / "q.parquet", row_group_size=7)
    jtexts = [f"json {i}" for i in range(5)]
    (tmp_path / "j.json").write_text(json.dumps([{"text": t} for t in jtexts]))
    return texts + ptexts + jtexts


@pytest.mark.parametrize("workers", [1, 2, 3, 8])
def test_local_files_are_split_between_workers_exactly_once(tmp_path, workers):
    from goku_llm.data.prepare import SourceSpec, iter_records

    texts = _mixed_local_files(tmp_path)
    spec = SourceSpec(name="x", files=[str(tmp_path / "*")])
    seen = [r["text"] for w in range(workers) for r in iter_records(spec, w, workers)]
    assert sorted(seen) == sorted(texts)


def test_each_worker_parses_only_its_share_of_a_jsonl_file(tmp_path, monkeypatch):
    from goku_llm.data import prepare

    (tmp_path / "a.jsonl").write_text("".join(json.dumps({"text": f"doc {i}"}) + "\n" for i in range(400)))
    calls = []
    real = json.loads
    monkeypatch.setattr(prepare.json, "loads", lambda s, *a, **k: calls.append(1) or real(s, *a, **k))
    spec = prepare.SourceSpec(name="x", files=[str(tmp_path / "a.jsonl")])
    got = list(prepare.iter_records(spec, 1, 4))
    assert 90 <= len(got) <= 110 and len(calls) == len(got)


def test_a_streamed_dataset_is_read_from_many_files_at_once_in_a_fixed_random_order(tmp_path):
    """Hub datasets list their files oldest crawl first: a slice from the start must not be one crawl."""
    pytest.importorskip("datasets")
    from goku_llm.data import prepare
    from goku_llm.data.prepare import SourceSpec, iter_records

    d = tmp_path / "hf"
    d.mkdir()
    for f in range(12):
        (d / f"part{f:02d}.jsonl").write_text("\n".join(json.dumps({"text": f"doc {f}-{i}"}) for i in range(5)))
    spec = SourceSpec(name="x", hf_dataset="json", hf_data_dir=str(d))
    order = [r["text"] for r in iter_records(spec)]
    assert sorted(order) == sorted(f"doc {f}-{i}" for f in range(12) for i in range(5))
    k = prepare.HUB_OPEN_FILES
    first_files = [t.split()[1].split("-")[0] for t in order[:k]]
    assert 1 < k < 12 and len(set(first_files)) == k  # k files read in turn
    assert set(first_files) != {str(f) for f in range(k)}  # chosen at random, not the first k
    assert order == [r["text"] for r in iter_records(spec)]  # the same order every time


def _local_text_mix(tmp_path, docs):
    (tmp_path / "a.jsonl").write_text("\n".join(json.dumps({"text": t}) for t in docs))
    mix = tmp_path / "mix.yaml"
    mix.write_text(yaml.safe_dump({"sources": [{"name": "local", "files": [str(tmp_path / "a.jsonl")],
                                                "val_tokens": 500}]}))
    return str(mix)


def _stamps(folder):
    return {f: os.stat(os.path.join(folder, f)).st_mtime_ns for f in sorted(os.listdir(folder))}


def test_prepare_keeps_a_source_already_prepared_from_the_same_files(tmp_path, capsys):
    tok = make_tokenizer(tmp_path)
    mix = _local_text_mix(tmp_path, corpus(200))
    out = tmp_path / "out"
    prepare_pretrain(mix, tok, str(out))
    before = _stamps(out / "local")
    capsys.readouterr()
    prepare_pretrain(mix, tok, str(out))
    assert "already prepared" in capsys.readouterr().out
    assert _stamps(out / "local") == before

    with open(tmp_path / "a.jsonl", "a") as f:  # more data: prepared again
        f.write("\n" + json.dumps({"text": "one more document about the cat"}))
    prepare_pretrain(mix, tok, str(out))
    assert json.loads((out / "local" / "manifest.json").read_text())["docs"] == 201

    (tmp_path / "t2").mkdir()
    other = make_tokenizer(tmp_path / "t2", vocab_size=600)  # another tokenizer: prepared again
    prepare_pretrain(mix, other, str(out))
    assert json.loads((out / "local" / "manifest.json").read_text())["tokenizer_sha256"] == file_sha256(other.path)


def _chat_mix(tmp_path, kind):
    if kind == "sft":
        recs = [{"messages": [{"role": "user", "content": f"question {i} the cat"},
                              {"role": "assistant", "content": f"answer {i} " + "sat " * (i % 9)}]} for i in range(40)]
        src = {"name": "chat", "format": "messages"}
    else:
        recs = [{"chosen": [{"role": "user", "content": f"q{i}"}, {"role": "assistant", "content": "good answer"}],
                 "rejected": [{"role": "user", "content": f"q{i}"}, {"role": "assistant", "content": "bad"}]}
                for i in range(20)]
        src = {"name": "prefs", "format": "chosen_rejected"}
    (tmp_path / f"{kind}.jsonl").write_text("\n".join(json.dumps(r) for r in recs))
    mix = tmp_path / f"{kind}.yaml"
    mix.write_text(yaml.safe_dump({"val_fraction": 0.1, "sources": [{**src, "files": [str(tmp_path / f"{kind}.jsonl")]}]}))
    return str(mix)


@pytest.mark.parametrize("kind", ["sft", "dpo"])
def test_chat_data_already_prepared_the_same_way_is_kept(tmp_path, capsys, kind):
    prepare = prepare_sft if kind == "sft" else prepare_dpo
    tok = make_tokenizer(tmp_path)
    mix, out = _chat_mix(tmp_path, kind), tmp_path / kind
    first = prepare(mix, tok, str(out), seq_len=64)
    before = _stamps(out)
    capsys.readouterr()
    assert prepare(mix, tok, str(out), seq_len=64) == first
    assert "already prepared" in capsys.readouterr().out
    assert _stamps(out) == before
    assert prepare(mix, tok, str(out), seq_len=48)["seq_len"] == 48  # prepared another way: done again


@pytest.mark.parametrize("kind", ["sft", "dpo"])
def test_chat_data_that_fails_to_save_never_looks_finished(tmp_path, monkeypatch, kind):
    prepare = prepare_sft if kind == "sft" else prepare_dpo
    tok = make_tokenizer(tmp_path)
    mix, out = _chat_mix(tmp_path, kind), tmp_path / kind
    prepare(mix, tok, str(out), seq_len=64)

    def disk_full(*a, **k):
        raise OSError(28, "No space left on device")

    monkeypatch.setattr(np, "save", disk_full)
    monkeypatch.setattr(np.lib.format, "open_memmap", disk_full)  # chat rows are written straight to disk
    with pytest.raises(OSError):
        prepare(mix, tok, str(out), seq_len=48)
    monkeypatch.undo()
    assert not (out / "info.json").exists()  # so the next run prepares it again instead of trusting half the files


def test_closing_a_hub_stream_closes_every_file_it_opened():
    from goku_llm.data.prepare import _round_robin

    held, closed = [], []  # held: references kept elsewhere, as the Hugging Face library keeps its own

    class File:
        def __init__(self, j):
            self.j = j

        def __iter__(self):
            def records():
                try:
                    for i in range(100):
                        yield {"text": f"file {self.j} record {i}"}
                finally:
                    closed.append(self.j)
            it = records()
            held.append(it)
            return it

    class Dataset:
        def shard(self, num_shards, index):
            return File(index)

    stream = _round_robin(Dataset(), 20, list(range(20)), 8)
    for _ in range(10):
        next(stream)
    stream.close()
    assert sorted(closed) == list(range(8))  # closed now, not when Python exits (where it can hang for minutes)


def test_every_stream_read_only_in_part_is_closed(tmp_path, monkeypatch):
    import goku_llm.data.prepare as p

    streams = spy_on_streams(monkeypatch, p)
    tok = make_tokenizer(tmp_path)
    mix = tmp_path / "mix.yaml"
    mix.write_text(yaml.safe_dump({"sources": [hub_source(tmp_path, "web", 400, max_tokens=2000, val_tokens=100)]}))
    list(p.iter_mixture_text(str(mix), 20))  # the tokenizer takes the first 20 documents
    p.prepare_pretrain(str(mix), tok, str(tmp_path / "pre"), batch_docs=10)  # stops at max_tokens
    chat = tmp_path / "chat.yaml"
    chat.write_text(yaml.safe_dump({"sources": [hub_source(
        tmp_path, "chat", records=[{"messages": [{"role": "user", "content": f"hi {i}"},
                                                 {"role": "assistant", "content": "hello"}]} for i in range(50)],
        format="messages", max_examples=5)]}))
    p.prepare_sft(str(chat), tok, str(tmp_path / "sft"), seq_len=64)  # stops at max_examples
    assert len(streams) == 3 and all(closed for _, closed in streams)


def _sft_fixture(tmp_path):
    """Chat sources with everything packing must handle: repeats, conversations cut to fit, ones left out."""
    def write(name, convs):
        (tmp_path / f"{name}.jsonl").write_text("\n".join(json.dumps({"messages": m}) for m in convs))

    write("chat", [[{"role": "user", "content": f"question {i} the cat"},
                    {"role": "assistant", "content": f"answer {i} " + "sat on the mat " * (i % 13)}] for i in range(45)])
    # a question too long for one row: cut to fit, nothing of the reply is left to train on
    write("long", [[{"role": "user", "content": f"tell me {i} " + "the dog ran " * 40},
                    {"role": "assistant", "content": "ok"}] for i in range(6)])
    mix = tmp_path / "sft.yaml"
    mix.write_text(f"""
sources:
  - name: chat
    files: ["{tmp_path}/chat.jsonl"]
    format: messages
    messages_field: messages
  - name: long
    files: ["{tmp_path}/long.jsonl"]
    format: messages
    messages_field: messages
    repeat: 2
  - name: identity
    generator: identity
    bot_name: Goku
    count: 7
val_fraction: 0.2
""")
    return str(mix)


def _sft_as_first_written(mix, tok, row_len, seed):
    """The rows prepare_sft has always made, worked out the plain way, to compare a leaner version against."""
    import random

    from goku_llm.data.conversations import encode_sft_example
    from goku_llm.data.prepare import iter_records, to_messages

    items = []
    for spec in load_mix(mix):
        for rec in iter_records(spec, seed=seed):
            msgs = to_messages(spec, rec)
            if msgs is not None:
                items += [msgs] * max(1, spec.repeat)
    random.Random(seed).shuffle(items)
    n_val = min(int(round(len(items) * 0.2)), 2000)
    out = {}
    for split, part in (("train", items[n_val:]), ("val", items[:n_val])):
        rows, cur, dropped = [], None, 0
        for msgs in part:
            ids, labs = (x[:row_len] for x in encode_sft_example(tok, msgs))
            if all(x == IGNORE_INDEX for x in labs[1:]):
                dropped += 1
                continue
            if cur is None or len(cur[0]) + len(ids) > row_len:
                cur = ([], [], [])
                rows.append(cur)
            doc = cur[2][-1] + 1 if cur[2] else 0
            cur[0].extend(ids), cur[1].extend(labs), cur[2].extend([doc] * len(ids))
        pads = (tok.pad_id, IGNORE_INDEX, -1)
        out[split] = [np.array([r[i] + [pads[i]] * (row_len - len(r[i])) for r in rows], np.int32).reshape(-1, row_len)
                      for i in range(3)] + [dropped]
    return out


def test_prepare_sft_makes_the_same_rows_as_ever(tmp_path):
    tok = make_tokenizer(tmp_path)
    mix = _sft_fixture(tmp_path)
    info = prepare_sft(mix, tok, str(tmp_path / "sft"), seq_len=64, seed=3)
    want = _sft_as_first_written(mix, tok, 65, seed=3)
    assert want["train"][3] > 0 and len(want["val"][0]) > 0  # the fixture leaves some out and holds some back
    for split in ("train", "val"):
        for i, name in enumerate(("tokens", "labels", "docs")):
            got = np.load(tmp_path / "sft" / f"{split}_{name}.npy")
            assert got.dtype == np.int32 and np.array_equal(got, want[split][i]), (split, name)
        assert info[f"{split}_dropped"] == want[split][3]
        assert info[f"{split}_rows"] == len(want[split][0])
        assert info[f"{split}_trained_tokens"] == int((want[split][1][:, 1:] != IGNORE_INDEX).sum())


def test_chat_data_takes_a_few_bytes_a_token_while_it_is_prepared(tmp_path):
    # SmolTalk is about a billion tokens. Held as Python lists of ints that takes about 90 GB of memory.
    import tracemalloc

    tok = make_tokenizer(tmp_path)
    reply = " ".join(["the cat sat on the mat and the dog ran"] * 12)
    convs = [{"messages": [{"role": "user", "content": f"question {i}"}, {"role": "assistant", "content": reply}]}
             for i in range(3000)]
    (tmp_path / "chat.jsonl").write_text("\n".join(json.dumps(c) for c in convs))
    mix = tmp_path / "sft.yaml"
    mix.write_text(f'sources:\n  - name: chat\n    files: ["{tmp_path}/chat.jsonl"]\n    format: messages\n')
    tracemalloc.start()
    try:
        prepare_sft(str(mix), tok, str(tmp_path / "sft"), seq_len=512)
        peak = tracemalloc.get_traced_memory()[1]
    finally:
        tracemalloc.stop()
    tokens = sum(int((np.load(tmp_path / "sft" / f"{s}_tokens.npy") != tok.pad_id).sum()) for s in ("train", "val"))
    assert tokens > 300_000
    assert peak / tokens < 25, f"{peak / tokens:.0f} bytes a token"


def test_validation_never_takes_more_than_a_tenth_of_a_source(tmp_path):
    # A source smaller than val_tokens (2M by default), as in a small trial run with one worker, must still
    # leave nearly all of its text to train on.
    tok = make_tokenizer(tmp_path)
    docs = corpus(200)
    (tmp_path / "a.jsonl").write_text("\n".join(json.dumps({"text": t}) for t in docs))
    mix = tmp_path / "mix.yaml"
    mix.write_text(f"sources:\n  - name: s\n    files: ['{tmp_path}/a.jsonl']\n")
    prepare_pretrain(str(mix), tok, str(tmp_path / "out"), workers=1)
    m = json.loads((tmp_path / "out" / "s" / "manifest.json").read_text())
    total = sum(len(tok.encode(t)) + 1 for t in docs)
    assert m["train_tokens"] + m["val_tokens"] == total
    assert 0 < m["val_tokens"] <= 0.12 * total

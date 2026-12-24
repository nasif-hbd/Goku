"""Command line: ``python -m goku_llm <command> [options]``. Run a command with --help for its options."""

from __future__ import annotations

import argparse
import dataclasses
import os
import sys
import traceback

USAGE = """usage: python -m goku_llm <command> [options]

Data
  make-datasets make every dataset training needs, in one go (e.g. --gb 10)
  sample-data   write small offline sample data for a laptop try-out
  download      save a data mix's Hugging Face sources as local files (e.g. --gb 10)
  tokenizer     train the tokenizer on a data mix
  prepare       tokenise pretraining data into shards (streams any source not downloaded)
  prepare-sft   tokenise and pack chat conversations
  prepare-dpo   tokenise preference pairs

Training (launch with torchrun for several GPUs)
  pretrain      learn language from raw text
  sft           learn to chat
  dpo           learn which answers people prefer

Planning
  estimate      memory, time and cost of a run; --dry-run checks a config

Using the model
  chat          talk to a model in the terminal
  serve         web chat page
  eval          validation loss and standard benchmarks
  export        convert to Hugging Face format (Transformers, vLLM, llama.cpp)
"""


def _download(argv):
    from .data.download import download_mix

    ap = argparse.ArgumentParser(prog="goku_llm download",
                                 description="Save a data mix's Hugging Face sources as local JSON Lines files, "
                                             "and write <out>/mix.yaml that reads them. Resumes if run again.")
    ap.add_argument("--data", required=True, help="data mix YAML")
    ap.add_argument("--out", required=True, help="folder for the files and the new mix.yaml")
    ap.add_argument("--gb", type=float, default=10.0,
                    help="total size to download, split between sources by weight (default 10; 0 = everything)")
    ap.add_argument("--part-mb", type=float, default=256.0, help="size of each file in MB (default 256)")
    ap.add_argument("--only", nargs="*", help="download only these sources (each still gets its share of --gb)")
    a = ap.parse_args(argv)
    download_mix(a.data, a.out, a.gb, a.part_mb, a.only)


def _tokenizer(argv):
    from .data.prepare import iter_mixture_text
    from .tokenizer import train_tokenizer

    ap = argparse.ArgumentParser(prog="goku_llm tokenizer")
    ap.add_argument("--data", required=True, help="data mix YAML (documents are sampled by mixture weight)")
    ap.add_argument("--vocab-size", type=int, default=65536)
    ap.add_argument("--docs", type=int, default=1_000_000, help="documents to train on")
    ap.add_argument("--min-frequency", type=int, default=2)
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    train_tokenizer(iter_mixture_text(a.data, a.docs), a.vocab_size, a.out, a.min_frequency, show_progress=True)
    print(f"tokenizer saved to {a.out}")


def _load_tok(path):
    from .tokenizer import GokuTokenizer

    return GokuTokenizer(path)


def _prepare(argv):
    from .data.prepare import prepare_pretrain

    ap = argparse.ArgumentParser(prog="goku_llm prepare")
    ap.add_argument("--data", required=True, help="data mix YAML")
    ap.add_argument("--tokenizer", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--workers", type=int, default=1, help="parallel tokenising processes per source")
    ap.add_argument("--shard-tokens", type=float, default=1e8)
    ap.add_argument("--only", nargs="*", help="prepare only these sources")
    a = ap.parse_args(argv)
    prepare_pretrain(a.data, _load_tok(a.tokenizer), a.out, a.workers, int(a.shard_tokens), only=a.only)


def _prepare_chat(kind):
    def run(argv):
        from .data import prepare as p

        ap = argparse.ArgumentParser(prog=f"goku_llm prepare-{kind}")
        ap.add_argument("--data", required=True, help="data mix YAML")
        ap.add_argument("--tokenizer", required=True)
        ap.add_argument("--out", required=True)
        ap.add_argument("--seq-len", type=int, required=True, help="must equal train.seq_len of the training config")
        ap.add_argument("--seed", type=int, default=0)
        a = ap.parse_args(argv)
        fn = p.prepare_sft if kind == "sft" else p.prepare_dpo
        fn(a.data, _load_tok(a.tokenizer), a.out, a.seq_len, a.seed)
    return run


def _train(stage):
    def run(argv):
        from .config import RunConfig
        from .train.trainer import run_training

        ap = argparse.ArgumentParser(prog=f"goku_llm {stage}")
        ap.add_argument("--config", required=True)
        ap.add_argument("--set", action="append", default=[], metavar="SECTION.KEY=VALUE",
                        help="override a config value, e.g. --set train.lr=1e-4 (repeatable)")
        ap.add_argument("--smoke", action="store_true",
                        help="20 steps at full size into <out_dir>-smoke, verifying checkpoint save/load")
        a = ap.parse_args(argv)
        cfg = RunConfig.load(a.config, a.set)
        if cfg.stage != stage:
            ap.error(f"{a.config} is a {cfg.stage} config, not {stage}")
        if a.smoke:
            t = cfg.train
            cfg.train = dataclasses.replace(t, total_steps=20, total_tokens=0, epochs=0, ckpt_every=10,
                                            eval_every=10, sample_every=10, log_every=1,
                                            warmup_steps=min(t.warmup_steps, 5), keep_every=0,
                                            out_dir=t.out_dir.rstrip("/") + "-smoke")
        run_training(cfg, smoke=a.smoke)
    return run


def _lazy(module):
    def run(argv):
        import importlib

        importlib.import_module(f"goku_llm.{module}").main(argv)
    return run


COMMANDS = {
    "make-datasets": _lazy("data.make_datasets"),
    "sample-data": _lazy("sample_data"),
    "download": _download,
    "tokenizer": _tokenizer,
    "prepare": _prepare,
    "prepare-sft": _prepare_chat("sft"),
    "prepare-dpo": _prepare_chat("dpo"),
    "pretrain": _train("pretrain"),
    "sft": _train("sft"),
    "dpo": _train("dpo"),
    "estimate": _lazy("estimate"),
    "chat": _lazy("chat"),
    "serve": _lazy("serve"),
    "eval": _lazy("eval"),
    "export": _lazy("export"),
}


# Commands that stream data from Hugging Face. They end without Python's shutdown: see _run_then_leave.
DATA_COMMANDS = {"make-datasets", "download", "tokenizer", "prepare", "prepare-sft", "prepare-dpo"}


def _run_then_leave(cmd, argv: list[str]) -> None:
    """Run a data command, then end the process at once, with the exit code Python would give.

    The Hugging Face datasets library reads Parquet files through Arrow, which reads ahead on threads of its own.
    Reads still in flight when a stream stops early outlive it, and on Python 3.13 waiting for them at exit
    never ends (the command has finished, then hangs). By this point every file the command writes is closed.
    """
    code = 0
    try:
        cmd(argv)
    except SystemExit as e:  # argparse: --help, or a usage error it has already printed
        if isinstance(e.code, int) or e.code is None:
            code = e.code or 0
        else:
            print(e.code, file=sys.stderr)
            code = 1
    except KeyboardInterrupt:
        print("\nstopped (Ctrl-C). Run the same command again to go on: work already finished is kept.", file=sys.stderr)
        code = 130
    except BaseException:
        traceback.print_exc()
        code = 1
    finally:
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(code)


def main(argv: list[str] | None = None) -> None:
    argv = sys.argv[1:] if argv is None else argv
    if not argv or argv[0] in ("-h", "--help", "help"):
        print(USAGE)
        return
    cmd = COMMANDS.get(argv[0])
    if cmd is None:
        print(f"unknown command {argv[0]!r}\n\n{USAGE}", file=sys.stderr)
        raise SystemExit(2)
    if argv[0] in DATA_COMMANDS:
        _run_then_leave(cmd, argv[1:])  # never returns
    cmd(argv[1:])


if __name__ == "__main__":
    main()

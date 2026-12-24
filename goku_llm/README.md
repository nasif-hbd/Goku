# Goku: a 10B-parameter chatbot, trained from scratch

Everything needed to train your own 10-billion-parameter language model and
turn it into a chatbot:

- the tokenizer;
- data download (streamed, or a fixed amount such as 10 GB saved as files)
  and preparation, or every dataset from one command (`make-datasets`);
- pretraining on many GPUs;
- chat fine-tuning (SFT) and preference tuning (DPO);
- a terminal chat and a web chat;
- evaluation;
- export to the standard tools (Hugging Face Transformers, vLLM, llama.cpp).

It is plain PyTorch, about 4,200 lines including comments, with no training framework to learn.

**What decides how good it gets.** At a fixed size, a model's quality comes
from how much compute and how much good text go into training. The code's job
is to waste none of that budget. That means:

- no crash after the GPUs are paid for;
- no run that can't resume;
- no silent blow-up;
- no data you aren't allowed to use.

The rest of this guide shows where each safeguard lives.

---

## 1. Try it on your laptop first (5–10 minutes, no GPU)

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r goku_llm/requirements.txt
bash goku_llm/try_it.sh
python -m goku_llm chat --model runs/test-dpo/final --temperature 0
```

`try_it.sh` trains a ~4M-parameter Goku on synthetic sample data through every
stage the 10B model goes through. Afterwards it answers questions like *"What
is the capital of Japan?"*. It isn't smart; it's proof that the whole pipeline
runs on your machine.

Run the tests (about 2 minutes on a CPU):

```bash
python -m pytest goku_llm/tests -q
```

## 2. What the 10B run needs

| | |
|---|---|
| Model | 10.13B parameters, 44 layers, 4096 wide, 32 query and 8 key/value heads, 65,536-token vocabulary, 4,096-token context |
| GPUs | at least 8 × 80 GB (H100, H200, A100-80GB) or 16 × 40 GB, NVIDIA |
| Disk | ~450 GB for tokenised data, plus ~120 GB per checkpoint (3 kept). Shared across nodes if you use several machines |
| Default training budget | 200B tokens ≈ 8,900 H100-hours ≈ 46 days on 8 H100s ≈ $22K at $2.50/GPU-hour |

Print the estimate for any setup before renting anything:

```bash
python -m goku_llm estimate --config goku_llm/configs/pretrain-10b.yaml --gpus 8 --gpu h100 --price 2.5 --dry-run
python -m goku_llm estimate --model goku-10b --gpus 64 --tokens 1e12   # a bigger run
```

More tokens make a better model. Today's strong open 8–10B models saw 10–15
trillion tokens. 200B tokens is the minimum for a model that holds a
conversation. Raise `train.total_tokens` whenever your budget allows; you can
do it mid-run (see "Train longer" below).

On a smaller budget, section 4 trains the same 10B model on a 10 GB download
in about half a day (~$250).

## 3. Train it, step by step

Run every command from the repository root.

### 3.1 Set up the GPU machine

```bash
pip install -r goku_llm/requirements.txt
hf auth login     # needed for The Stack (code), a gated dataset (older installs: huggingface-cli login)
```

Open <https://huggingface.co/datasets/bigcode/the-stack-dedup> and accept its
terms with the same account.

### 3.2 The training data (English)

Goku speaks English. `goku_llm/configs/data/pretrain-mix.yaml` lists the
training data:

- English educational web text (FineWeb-Edu): 75%
- math (FineMath): 10%
- Python code (The Stack): 15%

The math and code are there because they make the model reason better, not to
add languages.

If you ever want other languages, uncomment the FineWeb-2 entries in that file
*before* building the tokenizer. Examples for Bengali, Hindi, Spanish, Arabic
and Chinese are in it, and the Aya entry in `configs/data/sft-mix.yaml` adds
chat in those languages. After the tokenizer is built, adding a language means
starting over from 3.3.

### 3.3 Build the tokenizer

```bash
python -m goku_llm tokenizer --data goku_llm/configs/data/pretrain-mix.yaml \
    --vocab-size 65536 --docs 1000000 --out tokenizer/goku.json
```

Tokenizer training holds word counts in memory: 150,000 web documents took a
minute and 1.2 GB. Give it a machine with plenty of RAM, and lower `--docs` if
it runs out. Once you start preparing data, keep this file: data and models are
tied to it. Every stage checks that the tokenizer matches the one the data was
prepared with.

### 3.4 Download and tokenise the data

```bash
python -m goku_llm prepare --data goku_llm/configs/data/pretrain-mix.yaml \
    --tokenizer tokenizer/goku.json --out data/pretrain --workers 32
```

It streams from Hugging Face, so nothing has to fit in memory. Tokens are
stored as 16-bit integers, two bytes each. Run one source at a time with
`--only fineweb-edu`, or on several machines in parallel. This takes many hours
for 200B tokens, so start it early, ideally on a cheap CPU machine writing to
the shared disk. To save a fixed amount as files first, such as 10 GB, see
section 4.

### 3.5 Pretrain

First a 20-step **smoke test** at full size. It checks memory, speed, the
multi-GPU setup, and that a checkpoint saves and loads back exactly:

```bash
torchrun --nproc_per_node 8 -m goku_llm pretrain --config goku_llm/configs/pretrain-10b.yaml --smoke
```

Then the real run:

```bash
torchrun --nproc_per_node 8 -m goku_llm pretrain --config goku_llm/configs/pretrain-10b.yaml
```

For **several machines**, run this on each one, with `--node_rank` 0, 1, 2…:

```bash
torchrun --nnodes 4 --nproc_per_node 8 --node_rank $RANK \
    --rdzv_backend c10d --rdzv_endpoint $MASTER_HOST:29500 \
    -m goku_llm pretrain --config goku_llm/configs/pretrain-10b.yaml --set train.hsdp_shard_size=8
```

`hsdp_shard_size=8` shards the model within each machine and copies it across
machines, which keeps slow cross-machine traffic low. `out_dir` and the data
must be on storage every machine sees.

**Watching it.** Every 10 steps it prints the loss, learning rate, gradient
norm, tokens/second, GPU utilisation (MFU) and memory. Every 250 steps it
prints validation loss per data source. Every 1,000 steps it prints sample
continuations of a few prompts. Everything also goes to
`runs/goku-10b/metrics.jsonl`; set `train.wandb_project` for live charts.

What healthy looks like:

- The loss starts near 11, drops below 4 within a few thousand steps, then
  falls slowly.
- MFU is roughly 35–50% on H100s.
- The samples go from gibberish to fluent sentences.

**It resumes by itself.** Start the same command again after a crash,
preemption or reboot, and it continues from the latest checkpoint on exactly
the data that would have come next. `SIGTERM`/`SIGUSR1` (spot preemption,
`scancel`) saves a checkpoint before exiting.

**Bad steps are handled.** A step whose loss is not a number, or more than
1.5× the recent median, is skipped and logged. If more than 20 in a row are
skipped, the run stops with instructions. You then resume from an earlier
checkpoint with a lower learning rate.

**Train longer.** The learning rate holds steady for most of the run and only
decays in the last 15%. To extend, raise `train.total_tokens` (or pass
`--set train.total_tokens=400_000_000_000`) and restart. Do this before the
decay phase begins.

### 3.6 Teach it to chat (SFT)

```bash
python -m goku_llm prepare-sft --data goku_llm/configs/data/sft-mix.yaml \
    --tokenizer tokenizer/goku.json --out data/sft --seq-len 4096
torchrun --nproc_per_node 8 -m goku_llm sft --config goku_llm/configs/sft-10b.yaml
```

It trains on SmolTalk (about 1M conversations) plus a small generated set that
teaches the bot its name. Set `bot_name` and `creator` in `sft-mix.yaml`. The
loss counts only the assistant's replies, and packed conversations can't see
each other.

### 3.7 Teach it which answers people prefer (DPO)

```bash
python -m goku_llm prepare-dpo --data goku_llm/configs/data/dpo-mix.yaml \
    --tokenizer tokenizer/goku.json --out data/dpo --seq-len 2048
torchrun --nproc_per_node 8 -m goku_llm dpo --config goku_llm/configs/dpo-10b.yaml
```

The first start scores every pair with the SFT model and saves the result, so
no second 10B model has to sit in GPU memory. The log shows the DPO loss
(starts at 0.693), preference accuracy, and the reward margin.

### 3.8 Talk to it

```bash
python -m goku_llm chat  --model runs/goku-10b-dpo/final            # terminal
python -m goku_llm serve --model runs/goku-10b-dpo/final            # web chat at http://127.0.0.1:8000
```

A 10B model needs one GPU with about 24 GB in bf16. The web chat is for
personal use: it has no login and handles one conversation at a time. To serve
many people, export and use vLLM:

```bash
python -m goku_llm export --model runs/goku-10b-dpo/final --out exports/goku-10b
vllm serve exports/goku-10b          # OpenAI-compatible API
```

The export is a standard Hugging Face folder: Qwen3 layout, safetensors,
tokenizer and chat template. llama.cpp's `convert_hf_to_gguf.py` turns it into
GGUF for laptops and phones.

### 3.9 Measure it

```bash
python -m goku_llm eval --model runs/goku-10b/final --data goku_llm/configs/data/pretrain-mix.yaml \
    --data-dir data/pretrain --device cuda
pip install lm-eval
python -m goku_llm eval --hf-dir exports/goku-10b --benchmarks hellaswag,arc_easy,arc_challenge,piqa,mmlu,gsm8k
```

## 4. The 10 GB dataset: the same model, a shorter run

One command makes every dataset the training needs, on your machine:

```bash
hf auth login
```

```bash
python -m goku_llm make-datasets --gb 10
```

Log in once, and accept The Stack's terms (3.1) first: the code part of the
data is gated. Then `make-datasets` runs five steps:

1. **Downloads 10 GB of training text** into `data/raw/`: English web text,
   math and Python code (7.5, 1 and 1.5 GB, by the mix's weights), as JSON
   Lines files you can open and read.
2. **Builds the tokenizer**, `tokenizer/goku.json`.
3. **Tokenises the text** for pretraining into `data/pretrain-10gb/`, about
   2.2B tokens.
4. **Makes the chat data** for SFT in `data/sft/`: SmolTalk (about 1M
   conversations) plus a small set that teaches the bot its name.
5. **Makes the preference pairs** for DPO in `data/dpo/`: UltraFeedback,
   about 61,000 pairs.

At the end it prints what it made and the commands that train on it. The
folders are the ones `pretrain-10b-10gb.yaml`, `sft-10b.yaml` and
`dpo-10b.yaml` read, so no config needs editing.

- **Spread over the whole dataset.** Datasets on Hugging Face list their files
  oldest crawl first. The downloader reads randomly chosen files side by side,
  so the 10 GB isn't all from one 2013 crawl.
- **Traceable.** Every document keeps its URL; code keeps its repository and
  licence.
- **Resumable.** Stop it at any time (Ctrl-C) and run the same command again:
  the download carries on where it stopped, and finished steps are kept. Ask
  for more later (`--gb 50`) and it adds to what is there.
- **Checked first.** Before downloading anything it reads a record from every
  dataset, so a missing login or a dataset that moved stops it in seconds, not
  hours in. It also refuses to start if the disk doesn't have room for the
  download.

**What it needs.**

- About 30 GB of free disk: 10 GB of text, 5 GB of pretraining tokens, 13 GB
  of chat data and under 1 GB of pairs.
- Memory: about 5 GB for the chat data, the largest step, and 0.5 GB for
  each worker that tokenises text (one per CPU core, up to 32). On a machine
  with little memory, lower `--workers`.
- A fast connection. On a server it took about 15 MB/s from Hugging Face, so
  the download takes about 15 minutes; at home it can take an hour or more.
  A Hugging Face login also raises the limit on how fast you may download.

Then train on it:

```bash
python -m goku_llm estimate --config goku_llm/configs/pretrain-10b-10gb.yaml --gpus 8 --dry-run
torchrun --nproc_per_node 8 -m goku_llm pretrain --config goku_llm/configs/pretrain-10b-10gb.yaml --smoke
torchrun --nproc_per_node 8 -m goku_llm pretrain --config goku_llm/configs/pretrain-10b-10gb.yaml
torchrun --nproc_per_node 8 -m goku_llm sft --config goku_llm/configs/sft-10b.yaml --set init_from=runs/goku-10b-10gb/final
torchrun --nproc_per_node 8 -m goku_llm dpo --config goku_llm/configs/dpo-10b.yaml
```

Chat with it as in 3.8.

The same steps can also be run one at a time, for example to download on one
machine and prepare on another:

```bash
python -m goku_llm download --data goku_llm/configs/data/pretrain-mix.yaml --gb 10 --out data/raw
python -m goku_llm tokenizer --data data/raw/mix.yaml --vocab-size 65536 --docs 1000000 --out tokenizer/goku.json
python -m goku_llm prepare --data data/raw/mix.yaml --tokenizer tokenizer/goku.json --out data/pretrain-10gb --workers 16
python -m goku_llm prepare-sft --data goku_llm/configs/data/sft-mix.yaml --tokenizer tokenizer/goku.json --out data/sft --seq-len 4096
python -m goku_llm prepare-dpo --data goku_llm/configs/data/dpo-mix.yaml --tokenizer tokenizer/goku.json --out data/dpo --seq-len 2048
```

**What 10 GB can and can't do.** 10 GB is about 2.2B tokens, about 1% of the
200B in the full run. Training takes about 12 hours on 8 H100s (~$250) instead
of ~46 days. The 10B model learns to write fluent English but knows much less,
and a chatbot built on it will be weak. It is the way to rehearse the
full-size run on real data before paying for the long one. The long run can
keep this tokenizer. It can also keep this folder: a larger `--gb` adds to it,
then prepare again and run `pretrain-10b.yaml` with
`--set data.mix=data/raw/mix.yaml`. The full 200B tokens is about 900 GB of
files.

**The trainer won't stretch 10 GB too far.** The long config on this data
would show the model the same text about 90 times. That teaches it to memorise
rather than to learn. A run that would repeat any source more than 16 times
stops before it starts (`train.max_data_passes`); above 4 times it warns.

## 5. How it is built

| Part | Choice | Why |
|---|---|---|
| Architecture | pre-norm decoder, RMSNorm, RoPE (θ = 500k), grouped-query attention, SwiGLU | the recipe behind Llama 3 and Qwen3 |
| Stability | QK-norm, z-loss, scaled init of output layers, gradient clipping, skipping bad steps | avoids the loss spikes that kill long runs |
| Tokenizer | byte-level BPE, 65,536 tokens, letters kept with their combining marks, single digits | any language can be encoded; better arithmetic; chat-control tokens can't be typed by a user |
| Sharding | FSDP2 (or HSDP across machines), bf16 compute with fp32 master weights and optimizer | fits 10B on 8 GPUs; scales to hundreds |
| Schedule | warmup–stable–decay (1−√ decay) | training can be extended without restarting |
| Data order | deterministic in (seed, step, row) | the same batches on any GPU count; exact resume |
| Data reading | randomly chosen files of each dataset read side by side, in a fixed order | a slice of any size covers the whole dataset, not its oldest crawl |
| Data guard | a run that repeats any source more than 16 times won't start; above 4 it warns | data seen that often is memorised, wasting the compute |
| Checkpoints | sharded, atomic, auto-resume, rotate (keep last 3 plus milestones) | a crash mid-save can't corrupt the run |
| Post-training | SFT with assistant-only loss and document masking; DPO with precomputed reference | standard and memory-efficient |
| Export | Hugging Face Qwen3 layout | runs in the standard tools unchanged |

```
goku_llm/
  configs/            pretrain/sft/dpo configs for 10B and the tiny test model; data mixes
  model.py            the transformer (names match Hugging Face Qwen3)
  tokenizer.py        BPE training and encoding
  data/               download, prepare (tokenise), shards, deterministic loaders, chat format
  train/              trainer loop, tasks (pretrain/sft/dpo), losses, schedule, sharding, checkpoints
  generate.py         sampling with a KV cache
  chat.py serve.py    terminal and web chat
  eval.py export.py estimate.py
  tests/              runs on CPU
```

## 6. What has been tested, and what hasn't

The test suite runs on CPU. It covers:

- every model detail;
- tokenizer round trips in several scripts;
- deterministic data and exact resume;
- 2-process sharded training matching 1-process training;
- SFT masking and DPO maths;
- export matching Transformers' logits and chat template exactly;
- chat and the web server;
- the downloader: splitting the size by weight, resuming after a crash or a
  full disk, and reading its files back (offline, using local files in
  Hugging Face's format);
- `make-datasets`: every dataset from one command, keeping finished work on a
  second run;
- the chat data: packed exactly as before, in a few bytes of memory a token;
- the whole command-line pipeline.

Checked by hand against the real Hugging Face datasets, at a small size (30 MB
of web and math text, 3,000 SmolTalk conversations, 2,000 UltraFeedback
pairs):

- every step of `make-datasets`, and reading back what it made;
- that it stops in seconds, before downloading, when The Stack needs a login;
- a 750 MB download, tokenizer and tokenising run, which gave the memory
  figures in section 4.

The full 10 GB run has not been done.

The test suite **cannot** exercise:

- GPU kernels, bf16 on GPU and `torch.compile`;
- NCCL and multi-node networking;
- 10B-scale memory.

Your first `--smoke` run is the first real test of those. That's why it
exists. Run it before every big launch.

## 7. Troubleshooting

| Symptom | Fix |
|---|---|
| CUDA out of memory | `--set train.micro_batch_size=1`; keep `activation_checkpointing: true`; use more GPUs |
| Low tokens/s | check MFU in the log; across machines use `hsdp_shard_size` = GPUs per machine and fast interconnect (InfiniBand) |
| "run has diverged" | delete the newest `step_*` checkpoints back to before the trouble, lower `train.lr`, restart |
| "tokenised with a different tokenizer" | re-run `prepare` with the tokenizer named in the config |
| `per-GPU batch … not divisible` | make `global_batch_size` divisible by GPUs × `micro_batch_size` |
| Gated dataset errors | `hf auth login` and accept the dataset's terms on its page |
| "HTTP Error 429", "Rate limited" | Hugging Face is limiting your downloads. It waits and tries again by itself; if it gives up, run the same command again and it carries on. Logging in (`hf auth login`) raises the limit |
| "Hugging Face could not be reached" | check the internet connection (and any proxy or firewall), then run the same command again |
| A data step is "Killed" | the machine ran out of memory: lower `--workers` (tokenising) or `--docs` (tokenizer) |
| "would read it about N times" | the run is longer than the data supports: download more (`--gb`), lower `train.total_tokens` or `train.epochs`, or raise `train.max_data_passes` for a deliberate experiment |
| "not enough disk space" (download) | free space, or lower `--gb`; the download needs its size plus about 5% |

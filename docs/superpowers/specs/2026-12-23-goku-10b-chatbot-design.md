# Goku: a 10B-parameter chatbot trained from scratch

Status: built (owner asked for the code without further questions) · 2026-12-23

## Intent

The owner wants their own chatbot, built on a model of about 10 billion
parameters that they train themselves **from scratch**. They don't want to
start from someone else's weights. They want it as capable as possible.

Our reading of the why: a model that is theirs end to end, that they control
and can keep improving, rather than one rented from another provider.

What "capable" means in practice. At a fixed size, a model's capability is
set mostly by how much compute and text go into training. The code's job is
to make sure none of that budget is wasted: no out-of-memory crash after the
cluster is paid for, no run that can't resume, no silent numerical blow-up,
no unusable licence, no invisible regression. "No flaws" in this design means
*the code never becomes the weak link*. It does not mean the model is perfect.

## Goals

1. **One model design, 10.1B parameters.** It follows the modern
   decoder-only recipe (the same family as Llama 3 and Qwen3), and its layout
   matches the Hugging Face `Qwen3ForCausalLM` format exactly. That lets
   exported weights run in the standard tools (Transformers, vLLM, llama.cpp)
   with no custom code.
2. **The full pipeline from scratch**, one command per stage:
   `tokenizer` → `prepare` (download and tokenize data) → `pretrain` → `sft`
   (learn to chat) → `dpo` (learn which answers people prefer) → `export` →
   `chat` / `serve` / `eval`.
3. **Multi-GPU and multi-node training** with sharded weights and optimizer
   state, bf16, activation checkpointing and `torch.compile`.
4. **Exact resume.** Checkpoints hold the model, the optimizer, the scheduler,
   the data position and the RNG state. A crashed run resumes to the same
   numbers it would have produced.
5. **A cost and memory estimate before anything expensive runs.** Before
   training, it prints the parameter count, memory per GPU, expected
   tokens/second, days and dollars. A `--dry-run` builds the full 10B model on
   PyTorch's meta device (no memory used) to prove the configuration is
   consistent.
6. **A tiny test size** (about 5M parameters) that runs every stage on a
   CPU or a single small GPU in minutes. The test suite runs on it.
7. **Visible progress.** Training and validation loss, gradient norm,
   throughput, and sample generations from a fixed prompt set at every
   evaluation interval. Standard benchmarks run on exported checkpoints.
8. **Permissively licensed data only** (ODC-BY, Apache-2.0, MIT, CC-BY), so
   the owner is free to use the trained model, commercially included.

## Non-goals

- Matching frontier models. Budget sets the ceiling; the code only makes sure
  that budget isn't wasted.
- RL with PPO or GRPO, or reasoning-specific RL. Preference tuning is DPO
  only. RL can be added later on top of the same model code.
- Images, audio, tool use, or contexts longer than 8K tokens (pretraining at
  4K; RoPE scaling can extend this later).
- Tensor and pipeline parallelism. Sharded data parallel (FSDP2) is enough
  for 10B on 8–256 GPUs.
- Production serving at scale. Export to vLLM for that; the built-in server
  is for personal use and demos.
- Building new web-scale data cleaning or deduplication. We use datasets that
  are already curated.

## Anti-goals (failure even if it "works")

- Code that is correct at the tiny size but crashes or runs out of memory at
  10B on the first real step.
- A run that can't resume after a node failure, or resumes onto different
  data.
- Losses that turn NaN or spike without being detected.
- Evaluation numbers that can't be reproduced, or sample output presented as
  something it isn't.
- Coupling to Steward: no torch in the root `requirements.txt` and no change
  to the Steward Dockerfile.

## Constraints

- **Compute** (the owner's side). At 10B, training state is about 16 bytes
  per parameter, about 162 GB in total before activations. Minimum practical
  setup: 8 × 80 GB GPUs (H100/A100 80GB) or 16 × 40 GB. NVIDIA and CUDA are
  the primary target. AMD (ROCm) may work through PyTorch but isn't tested.
- **Cost reference**, at about 40% utilisation of H100s (about 400 TFLOP/s
  each), with FLOPs ≈ 6 × params × tokens:

  | Tokens | H100-hours | ≈ Cost at $2.50/hr | Days on 8 GPUs |
  |---|---|---|---|
  | 200B (minimum usable) | ~8,400 | ~$21K | ~44 |
  | 1T | ~42,000 | ~$105K | ~220 |
  | 15T (today's strong 8–10B open models) | ~630,000 | ~$1.6M | — |

- **This build environment** has no GPU (4 CPUs, 15 GB RAM) and can't reach
  huggingface.co. All automated tests run on CPU with synthetic or local data.
  GPU kernels, bf16 on GPU, NCCL, multi-node runs, and real dataset downloads
  can't be exercised here. The owner's first GPU run is the first real test of
  those, so the code includes a short `--smoke` mode for that first run.
- **Repo layout.** The repo root already has a file named `Goku` (the
  birthday page). A directory called `goku/` would collide with it on
  case-insensitive filesystems (the macOS and Windows defaults). So the
  package is `goku_llm/`.

## Approaches

**Model origin.** The owner chose this.

| | From scratch (chosen) | Fine-tune an open model |
|---|---|---|
| Ownership | Every weight trained by the owner | The base model's licence applies |
| Cost to a usable bot | ~$20K and up | ~hundreds of dollars |
| Capability per dollar | Lower | Much higher |

The owner picked from scratch.

**Training framework.** Our call. The owner handed us the how.

1. **Plain PyTorch with FSDP2** (`torch.distributed.fsdp.fully_shard`),
   `torch.compile`, and `scaled_dot_product_attention` (flash kernels).
   **Chosen.** One readable codebase with no heavy framework, and it scales
   well for 10B on up to hundreds of GPUs. A 40–50% hardware utilisation is
   realistic. The cost: lower peak throughput than Megatron at very large
   scale, since there's no tensor or pipeline parallelism.
2. **Megatron-LM / NeMo.** The fastest option at large scale, but heavy to
   install and pin, and hard to read or change. It's overkill for 10B.
3. **Hugging Face Transformers + Accelerate/DeepSpeed.** A familiar
   ecosystem, but slower and opaque for pretraining, with less control over
   data order, resume and memory. We keep compatibility with this ecosystem
   through `export` instead.

## The design

### Model (`goku_llm/model.py`)

A decoder-only transformer, pre-norm, matching the Qwen3 layout.

| Setting | `goku-10b` | `goku-test` |
|---|---|---|
| Layers | 44 | 4 |
| Hidden size | 4096 | 256 |
| Attention heads / KV heads (GQA) | 32 / 8 | 4 / 2 |
| Head dim | 128 | 64 |
| FFN (SwiGLU) hidden | 14336 | 768 |
| Vocab | 65,536 | 4,096 (small test tokenizer) |
| Context (pretrain) | 4096 | 256 |
| Parameters | **10.13B** (9.60B non-embedding) | ~4.2M (tied embeddings) |

- RMSNorm everywhere. **QK-norm** (RMSNorm on queries and keys per head)
  for stability at scale, as in Qwen3 and OLMo 2.
- RoPE with θ = 500,000. Separate (untied) input and output embeddings at
  10B. No biases.
- A small z-loss on the logits (1e-4) to keep them bounded.
- Init: normal(0, 0.02). Output projections are scaled by
  1/√(2 × layers).
- Inference: KV-cache decoding. The full forward pass and the cached
  step-by-step decode must give the same logits; this is tested.

### Tokenizer (`goku_llm/tokenizer.py`)

- Byte-level BPE with a 65,536 vocabulary, trained with Hugging Face
  `tokenizers` on a few-GB sample of the pretraining mix. Byte-level means
  any text can be encoded, with no unknown tokens.
- Special tokens: `<|endoftext|>`, `<|im_start|>`, `<|im_end|>`, `<|pad|>`.
- Chat format: ChatML (`<|im_start|>role\n…<|im_end|>`). It's shared by SFT,
  DPO, chat and export, so the exported model's chat template is right in
  vLLM and Transformers.

### Data (`goku_llm/data/`)

- `prepare` streams Hugging Face datasets listed in a mixture YAML. Each
  entry has a dataset id, config, text field, weight and licence. It
  tokenizes in parallel and appends EOS between documents, then writes
  shards of about 100M tokens plus a manifest with token counts and the
  tokenizer's hash. Shards are `uint16` whenever the vocabulary fits, which
  halves the disk needed.
- Hub datasets are read from randomly chosen files side by side, in a fixed
  order. Hub datasets list their files oldest crawl first, so reading from
  the start would make any slice, such as the first 170B tokens of FineWeb-Edu,
  come from the oldest crawls.
- `download` saves a fixed amount of a mix (for example `--gb 10`) as local
  JSON Lines files, split by weight. It keeps only the fields training reads,
  plus attribution fields, and writes a mix file that reads them. It resumes
  after interruption and checks free disk first. Added at the owner's request
  for a 10 GB dataset (2026-12-24).
- `make-datasets` runs the whole data side in one command (download, tokenizer,
  pretraining tokens, SFT and DPO data) into the folders the 10B configs read.
  Each step keeps finished work: a source or chat set already prepared from the
  same inputs with the same tokenizer is skipped. Before downloading, it reads
  one record from every source, so a missing login or a wrong field name stops
  it at once. Added at the owner's request ("make the datasets", 2026-12-24).
- Checked against the real Hub at a small size (2026-12-24). That check
  settled four things:
  - 4 files are read side by side, not 8: fineweb-edu took 0.9 GB of memory
    with 1 file open, 2.1 GB with 4 and 6.6 GB with 8.
  - Chat data is kept as flat token arrays (5 bytes a token) and packed
    straight to disk. Python lists took about 92 bytes a token, about 90 GB
    for SmolTalk.
  - Validation takes one document in ten until it has its 2M tokens, so a
    small source keeps most of its text for training.
  - The data commands end the process themselves once their files are closed.
    Arrow's read-ahead threads otherwise deadlock Python 3.13's shutdown
    after a stream is closed early.
- Default pretraining mix (permissive licences): FineWeb-Edu (English web,
  ODC-BY), FineMath (math, ODC-BY), plus a permissively licensed code
  dataset. The exact code set is picked and checked during the build. If
  more languages are wanted, FineWeb-2 (ODC-BY) supplies them.
- Loader: memory-mapped shards. It samples by mixture weight, takes
  fixed-length windows from the packed token stream, and gives each rank a
  disjoint slice. Its position is a pure function of (seed, step, rank), so
  resume is exact and needs no saved buffers.
- A held-out validation split for each source.

### Training (`goku_llm/train/`)

- One trainer core used by pretrain, SFT and DPO. It launches with
  `torchrun` on one or many nodes.
- FSDP2 shards each transformer block, with bf16 compute and fp32 master
  weights and optimizer state. Activation checkpointing is per block and can
  be turned off. `torch.compile` applies per block.
- AdamW (β = 0.9/0.95, weight decay 0.1 on matrices only) with gradient
  clipping at 1.0.
- **Warmup–stable–decay learning-rate schedule.** Training can be extended
  without restarting, and any checkpoint can be "cooled down" into a strong
  final model.
- Defaults for 10B: peak LR 3e-4, global batch about 4M tokens (1024 ×
  4096), warmup 2,000 steps, decay over the last 10–20%. Gradient
  accumulation fills the batch on any GPU count.
- Safety rails:
  - A pretraining run that would read any source more than
    `train.max_data_passes` (16) times refuses to start, and one above 4
    passes warns. This stops a long config from being pointed at a small
    download, which would train a memoriser.
  - A step with non-finite loss or gradients is skipped and logged.
  - Loss spikes (above k × the running median) are logged and counted.
  - If spikes persist, the run stops and points to the last good checkpoint.
  - Memory and peak-allocation logging.
- Checkpoints use `torch.distributed.checkpoint` (sharded, async). Every N
  steps, keep the last K plus milestones. The trainer auto-resumes from the
  latest checkpoint. Checkpoints load onto a different GPU count.
- Logging: console plus JSONL, optional Weights & Biases. Metrics: loss,
  validation loss per source, gradient norm, LR, tokens/s, utilisation, and
  memory.
- `estimate` and `--dry-run` as in Goal 5. `--smoke` runs about 20 steps at
  the real size, then a checkpoint save and resume, to validate a new
  cluster in minutes.

### Post-training

- **SFT**: conversations in ChatML. Loss is computed only on assistant
  tokens, with examples packed to the context length. Default data:
  SmolTalk (Apache-2.0), plus a small generated identity set ("I'm Goku…").
  The bot's name and maker are configurable.
- **DPO**: preference pairs (default: UltraFeedback binarized, MIT).
  Reference-model log-probs are **precomputed once** and stored, so a second
  10B model never has to sit in GPU memory. β = 0.1.

### Using the model

- `export` writes a Hugging Face `Qwen3ForCausalLM` folder (safetensors,
  config, tokenizer, chat template). The test checks that Transformers
  produces the same logits as our model.
- `chat`: a terminal conversation with streaming output, a system prompt, and
  temperature, top-p and top-k settings. When the context fills, the oldest
  turns are trimmed.
- `serve`: a small FastAPI server with a single-page web chat and streaming.
- `eval`: validation perplexity, plus standard benchmarks (HellaSwag, ARC,
  PIQA, MMLU, GSM8K) through `lm-evaluation-harness` on an exported
  checkpoint.

### Configs and layout

```
goku_llm/
  configs/        goku-10b.yaml, goku-test.yaml, data mixes, sft.yaml, dpo.yaml
  model.py        transformer + KV-cache generation
  tokenizer.py
  data/           prepare, shards, loader, chat formatting
  train/          trainer core, pretrain, sft, dpo, checkpointing, schedule
  estimate.py     memory / time / cost estimator, dry run
  export.py       -> Hugging Face Qwen3 format
  chat.py, serve.py, eval.py
  tests/          CPU test suite on goku-test
  requirements.txt  (torch etc. — separate from Steward's)
  README.md       step-by-step: rent GPUs → train → chat
```

### Testing

The tests run on CPU in this environment:

- Model: shapes and causal masking. Cached decode equals the full forward
  pass. The 10B configuration counts 10.13B parameters on the meta device.
- Data: tokenization round-trip, shard writing, mixture weights,
  deterministic loader positions, and exact resume.
- Training: loss falls when the tiny model overfits a small corpus.
  Checkpoint → resume produces bit-identical subsequent losses. A 2-process
  FSDP2 run on CPU (gloo backend) matches the single-process run.
- SFT loss masking. The DPO loss is checked against a hand-computed value.
- Export: Transformers' logits equal ours.
- Chat and serve: generation runs and stops at `<|im_end|>`.

## Decided by the owner

- Train from scratch. Don't start from open weights.
- Size: about 10B parameters.
- The owner runs the training themselves.
- A 10 GB dataset (2026-12-24). It ships as the `download` command plus
  `configs/pretrain-10b-10gb.yaml`, which trains the 10B model for one pass
  over it. 10 GB is about 2.2B tokens, about 1% of the 200B target. The
  guide says plainly that this trains a much weaker model, best used as a
  full-size rehearsal.

## Our calls (open to correction)

- Plain PyTorch with FSDP2, Qwen3-compatible layout, 44 layers giving
  10.13B parameters.
- A new 65K byte-level BPE tokenizer trained on the owner's mix.
- Permissively licensed data only.
- Default token target of 200B (about $21K). It's one number in the config,
  and the estimator shows the cost of any choice.
- Default hardware assumption: 8 × 80 GB NVIDIA GPUs.
- Chatbot name "Goku", configurable.
- The package lives in `goku_llm/`, separate from Steward.

## Languages (decided 2026-12-23: English only)

The owner chose English only, with no other human languages. Code and math
data stay in the mix: they are not human languages, and they improve
reasoning. Keeping to one language gives every training token to English, which
is the best use of a fixed budget.

Ready-made FineWeb-2 entries (Bengali, Hindi, Spanish, Arabic, Chinese) stay
commented in `configs/data/pretrain-mix.yaml`, with an Aya entry in
`sft-mix.yaml`. They are there in case the decision changes before the
tokenizer is built; after that, adding a language means rebuilding the
tokenizer and re-preparing the data.

## Left to the builder

- The exact code dataset, after checking its licence and access.
- Spike-detection thresholds, checkpoint interval, and the number of
  checkpoints kept.
- Whether to mask attention across document boundaries in packed sequences.
  Default: plain causal attention over the packed stream.

#!/usr/bin/env bash
# Train a tiny Goku (~5M parameters) end to end on a laptop in a few minutes, using
# synthetic sample data. It runs every stage the 10B model goes through, so you can
# see the whole pipeline work before renting GPUs. Run from the repository root.
set -euo pipefail
PY=${PYTHON:-python}

$PY -m goku_llm sample-data --out data/sample
$PY -m goku_llm tokenizer --data goku_llm/configs/data/sample-pretrain.yaml --vocab-size 4096 --docs 100000 \
    --out tokenizer/sample.json
$PY -m goku_llm prepare --data goku_llm/configs/data/sample-pretrain.yaml --tokenizer tokenizer/sample.json \
    --out data/sample/pretrain
$PY -m goku_llm pretrain --config goku_llm/configs/test/pretrain.yaml

$PY -m goku_llm prepare-sft --data goku_llm/configs/data/sample-sft.yaml --tokenizer tokenizer/sample.json \
    --out data/sample/sft --seq-len 128
$PY -m goku_llm sft --config goku_llm/configs/test/sft.yaml

$PY -m goku_llm prepare-dpo --data goku_llm/configs/data/sample-dpo.yaml --tokenizer tokenizer/sample.json \
    --out data/sample/dpo --seq-len 128
$PY -m goku_llm dpo --config goku_llm/configs/test/dpo.yaml

echo
echo "Done. Talk to it:  $PY -m goku_llm chat --model runs/test-dpo/final --temperature 0"
echo "Try: What is the capital of Japan?   What does a cow say?   Who are you?"

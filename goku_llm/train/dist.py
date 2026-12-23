"""Process-group setup and model sharding (FSDP2)."""

from __future__ import annotations

import os
from dataclasses import dataclass

import torch
import torch.distributed as dist
from torch.distributed.device_mesh import DeviceMesh, init_device_mesh
from torch.distributed.fsdp import MixedPrecisionPolicy, fully_shard

from ..config import ModelConfig, TrainConfig
from ..model import Transformer


@dataclass
class DistContext:
    rank: int
    world: int
    local_rank: int
    device: torch.device
    mesh: DeviceMesh
    owns_process_group: bool

    @property
    def is_main(self) -> bool:
        return self.rank == 0

    def barrier(self) -> None:
        dist.barrier()

    def close(self) -> None:
        if self.owns_process_group and dist.is_initialized():
            dist.barrier()
            dist.destroy_process_group()


def setup(hsdp_shard_size: int = 0) -> DistContext:
    """Join the process group started by ``torchrun``, or create a one-process group when run directly."""
    cuda = torch.cuda.is_available()
    backend = "nccl" if cuda else "gloo"
    owns = False
    if not dist.is_initialized():
        owns = True
        if "RANK" in os.environ and "WORLD_SIZE" in os.environ:
            if cuda:
                torch.cuda.set_device(int(os.environ.get("LOCAL_RANK", 0)))
            dist.init_process_group(backend)
        else:
            if cuda:
                torch.cuda.set_device(0)
            dist.init_process_group(backend, store=dist.HashStore(), rank=0, world_size=1)
    rank, world = dist.get_rank(), dist.get_world_size()
    local_rank = int(os.environ.get("LOCAL_RANK", rank if world == 1 else 0))
    device = torch.device("cuda", torch.cuda.current_device()) if cuda else torch.device("cpu")
    dev_type = device.type
    if hsdp_shard_size and world > hsdp_shard_size:
        if world % hsdp_shard_size:
            raise ValueError(f"hsdp_shard_size {hsdp_shard_size} must divide the GPU count {world}")
        mesh = init_device_mesh(dev_type, (world // hsdp_shard_size, hsdp_shard_size),
                                mesh_dim_names=("replicate", "shard"))
    else:
        mesh = init_device_mesh(dev_type, (world,), mesh_dim_names=("shard",))
    if cuda:
        torch.backends.cuda.matmul.allow_tf32 = True
        torch.backends.cudnn.allow_tf32 = True
    return DistContext(rank, world, local_rank, device, mesh, owns)


def compute_dtype(train: TrainConfig) -> torch.dtype:
    return torch.bfloat16 if train.dtype == "bfloat16" else torch.float32


def build_model(mcfg: ModelConfig, train: TrainConfig, ctx: DistContext) -> Transformer:
    """Build on the meta device, shard each block, then materialise only this GPU's shard and initialise it."""
    with torch.device("meta"):
        model = Transformer(mcfg)
    model.set_gradient_checkpointing(train.activation_checkpointing)
    if train.compile and ctx.device.type == "cuda":
        for layer in model.layers:
            layer.compile()
    if train.dtype == "bfloat16":
        mp = MixedPrecisionPolicy(param_dtype=torch.bfloat16, reduce_dtype=torch.float32)
    else:
        mp = MixedPrecisionPolicy()
    for layer in model.layers:
        fully_shard(layer, mesh=ctx.mesh, mp_policy=mp, reshard_after_forward=True)
    fully_shard(model, mesh=ctx.mesh, mp_policy=mp, reshard_after_forward=True)
    model.to_empty(device=ctx.device)
    model.init_weights(seed=train.seed)
    return model


def make_optimizer(model: torch.nn.Module, train: TrainConfig, device: torch.device) -> torch.optim.Optimizer:
    """AdamW; weight decay on weight matrices only (not norms, not the input embedding)."""
    decay, no_decay = [], []
    for name, p in model.named_parameters():
        (decay if p.ndim >= 2 and not name.startswith("embed_tokens") else no_decay).append(p)
    groups = [{"params": decay, "weight_decay": train.weight_decay}, {"params": no_decay, "weight_decay": 0.0}]
    kw: dict = {"fused": True} if device.type == "cuda" else {"foreach": True}
    return torch.optim.AdamW(groups, lr=train.lr, betas=(train.beta1, train.beta2), eps=train.eps, **kw)


def all_reduce_sum(values: list[float] | torch.Tensor, device: torch.device) -> torch.Tensor:
    t = values if isinstance(values, torch.Tensor) else torch.tensor(values, dtype=torch.float64, device=device)
    t = t.to(device=device, dtype=torch.float64)
    dist.all_reduce(t, op=dist.ReduceOp.SUM)
    return t

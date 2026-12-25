"""
Makes small INT8 copies of the translation models that CTranslate2 can run:

    python -m scripts.get_fast_translator

Uses the models that are already in backend/models/ and downloads nothing. Needs about 2 GB of free disk
space and 3.5 GB of free memory while it runs. The originals stay as they are. Then set
TRANSLATION_ENGINE=ctranslate2 in .env; without that line, the app keeps using PyTorch.

There are two copies, because CTranslate2 cannot switch an adapter on and off:

  nllb-int8       NLLB-200 alone, for English <-> Kiswahili
  nllb-maa-int8   NLLB-200 with the Maa adapter merged in, for English -> Maa

The Maa copy falls under the adapter's licence (cc-by-nc-4.0, non-commercial).
"""

import gc
import os
import shutil
import sys

from app.config import settings
from app.nlp.translator import FAST_MODELS, MAA_TOKEN_ID, _local_snapshot, add_maa_token
from scripts.get_paza import free_memory_gb

NEEDED_DISK_GB = 2
NEEDED_MEMORY_GB = 3.5


def _load_slowly(model_class, folder: str, config, dtype):
    """Like from_pretrained(), but takes one weight at a time from the file, with half the memory."""
    import torch

    with torch.device("meta"):  # the structure without any weights
        model = model_class(config)
    for part in (model.model.encoder, model.model.decoder):  # calculated, not in the file
        empty = part.embed_positions
        part.embed_positions = type(empty)(config.max_position_embeddings, config.d_model, config.pad_token_id)
    weights = torch.load(os.path.join(folder, "pytorch_model.bin"), mmap=True, weights_only=True, map_location="cpu")
    words = torch.nn.Parameter(weights["model.shared.weight"][: MAA_TOKEN_ID + 1].to(dtype), requires_grad=False)
    for name, _ in list(model.named_parameters(remove_duplicate=False)):
        holder, _, attribute = name.rpartition(".")
        shared = holder.endswith(("shared", "embed_tokens", "lm_head"))
        weight = words if shared else torch.nn.Parameter(weights[name].to(dtype), requires_grad=False)
        setattr(model.get_submodule(holder), attribute, weight)
    config.vocab_size = MAA_TOKEN_ID + 1
    return model.eval()


def _merge(model, adapter, prefix: str = "base_model.model.") -> None:
    """Adds the adapter to the weights, as PEFT does while it translates: W + scaling * B @ A."""
    import torch

    scaling = 32 / 16  # lora_alpha / r; checked in _check_adapter
    suffix = ".lora_A.weight"
    for name in [k[len(prefix):-len(suffix)] for k in adapter.keys() if k.endswith(suffix)]:
        module = model.get_submodule(name)
        a = adapter.get_tensor(f"{prefix}{name}{suffix}")
        b = adapter.get_tensor(f"{prefix}{name}.lora_B.weight")
        # A new tensor: lm_head shares its weights with the word embeddings, which must not change.
        merged = module.weight.detach().clone()
        for start in range(0, len(b), 20_000):  # in parts, to save memory
            part = slice(start, start + 20_000)
            merged[part] = (merged[part].float() + scaling * (b[part] @ a)).to(merged.dtype)
        module.weight = torch.nn.Parameter(merged, requires_grad=False)


def _quantize(spec) -> None:
    """
    What spec.optimize("int8") does, with the same numbers. But that needs 2 GB more for the word
    tables (256205 x 1024), so these are done in parts here.
    """
    import numpy as np
    import torch
    from ctranslate2.specs.model_spec import NumpyVariable, Variable, index_spec

    spec._alias_variables()
    big = [k for k, v in spec.variables().items() if isinstance(v, Variable) and v.shape[:1] == [MAA_TOKEN_ID + 1]]
    for name in big:
        scope, _, attribute = name.rpartition("/")
        layer = index_spec(spec, scope)
        table = getattr(layer, attribute).tensor
        numbers = np.empty(tuple(table.shape), np.int8)
        scales = np.empty(len(table), np.float32)
        for start in range(0, len(table), 20_000):
            part = table[start:start + 20_000].to(torch.float32).numpy()
            largest = np.abs(part).max(axis=1)
            largest[largest == 0] = 127
            scales[start:start + 20_000] = scale = np.float32(127) / largest
            numbers[start:start + 20_000] = np.rint(part * scale[:, None])
        setattr(layer, attribute, NumpyVariable(numbers))
        setattr(layer, attribute + "_scale", NumpyVariable(scales))
    spec._quantize("int8", variable_filter=lambda name: name not in big)


def _check_adapter(folder: str) -> None:
    import json

    with open(os.path.join(folder, "adapter_config.json"), encoding="utf-8") as f:
        config = json.load(f)
    unusual = [k for k in ("use_dora", "use_rslora", "rank_pattern", "alpha_pattern", "modules_to_save") if config.get(k)]
    if (config["r"], config["lora_alpha"], config["bias"]) != (16, 32, "none") or unusual:
        sys.exit("This adapter is of another kind than the one this script knows, so it was not converted.")


def convert(target: str, base: str, adapter_folder: str, with_maa: bool) -> None:
    from ctranslate2.converters import TransformersConverter
    from safetensors import safe_open

    adapter = safe_open(os.path.join(adapter_folder, "adapter_model.safetensors"), "pt")

    class Converter(TransformersConverter):
        def load_model(self, model_class, path, config, dtype, **_):
            model = _load_slowly(model_class, path, config, dtype)
            row = adapter.get_slice("base_model.model.lm_head.base_layer.weight")[MAA_TOKEN_ID:MAA_TOKEN_ID + 1]
            model.get_input_embeddings().weight.data[MAA_TOKEN_ID] = row[0].to(model.dtype)
            if with_maa:
                _merge(model, adapter)
            return model

        def load_tokenizer(self, tokenizer_class, path, **kwargs):
            tokenizer = tokenizer_class.from_pretrained(path, local_files_only=True, **kwargs)
            add_maa_token(tokenizer)
            return tokenizer

    unfinished = target + ".unfinished"
    shutil.rmtree(unfinished, ignore_errors=True)
    spec = Converter(base, load_as_float16=True)._load()
    spec.validate()
    _quantize(spec)
    os.makedirs(unfinished)
    spec.save(unfinished)
    os.replace(unfinished, target)


def main() -> None:
    base = _local_snapshot(settings.TRANSLATION_BASE_MODEL, settings.TRANSLATION_CACHE_DIR)
    adapter = _local_snapshot(settings.TRANSLATION_ADAPTER_MODEL, settings.TRANSLATION_CACHE_DIR)
    if not base or not adapter:
        sys.exit("The translation models are not downloaded yet. Translate something once, then run this again.")
    _check_adapter(adapter)
    for name, with_maa in (("native", False), ("maa", True)):
        target = FAST_MODELS[name]
        if os.path.isfile(os.path.join(target, "model.bin")):
            print(f"Already there: {target}")
            continue
        disk = shutil.disk_usage(settings.TRANSLATION_CACHE_DIR).free / 1e9
        if disk < NEEDED_DISK_GB:
            sys.exit(f"Only {disk:.1f} GB of disk space is free, but this needs {NEEDED_DISK_GB} GB.")
        if free_memory_gb() < NEEDED_MEMORY_GB:
            sys.exit(
                f"Only {free_memory_gb():.1f} GB of memory is free, but this needs {NEEDED_MEMORY_GB} GB. "
                "Close other programs and run this again."
            )
        print(f"Making {target} …", flush=True)
        convert(target, base, adapter, with_maa)
        gc.collect()
    print("Done. To use them, set TRANSLATION_ENGINE=ctranslate2 in .env and restart the API and the worker.")


if __name__ == "__main__":
    main()

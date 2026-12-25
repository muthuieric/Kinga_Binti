"""
Downloads Microsoft's Paza speech model and makes a small INT8 copy that faster-whisper can use:

    python -m scripts.get_paza

Needs about 5 GB of free disk space and 2.5 GB of free memory while it runs. The original (3.2 GB) is
deleted at the end, and 0.8 GB stay in backend/models/. Run it again if the download breaks off: it goes
on where it stopped. "--clean" only deletes such an unfinished download.

Model: https://huggingface.co/microsoft/paza-whisper-large-v3-turbo (MIT licence). Microsoft
recommends it for research, not for real use without further testing.
"""

import argparse
import os
import shutil
import sys

from app.config import settings
from app.routers.transcribe import SPEECH_MODELS

REPO = "microsoft/paza-whisper-large-v3-turbo"
REVISION = "8a0bd24795b298b2f3678fcd8129c0a1c2b4ee22"
TARGET = SPEECH_MODELS["paza-whisper-turbo"]
DOWNLOAD = os.path.join(settings.TRANSLATION_CACHE_DIR, "paza-download")
UNFINISHED = TARGET + ".unfinished"
NEEDED_DISK_GB = 5
NEEDED_MEMORY_GB = 2.5


def free_memory_gb() -> float:
    with open("/proc/meminfo") as f:
        available = next(line for line in f if line.startswith("MemAvailable"))
    return int(available.split()[1]) / 1024**2


def clean() -> None:
    for folder in (DOWNLOAD, UNFINISHED):
        shutil.rmtree(folder, ignore_errors=True)


def download() -> None:
    from huggingface_hub import snapshot_download

    os.makedirs(DOWNLOAD, exist_ok=True)
    # What an earlier attempt already has needs no space again.
    present = sum(f.stat().st_size for f in _files(DOWNLOAD)) / 1e9
    free = shutil.disk_usage(DOWNLOAD).free / 1e9
    if free + present < NEEDED_DISK_GB:
        sys.exit(f"Only {free:.1f} GB of disk space is free, but this needs {NEEDED_DISK_GB} GB.")
    snapshot_download(
        REPO, revision=REVISION, local_dir=DOWNLOAD, max_workers=1,
        allow_patterns=["*.json", "merges.txt", "model.safetensors"],
    )


def _files(folder: str):
    for entry in os.scandir(folder):
        if entry.is_dir(follow_symlinks=False):
            yield from _files(entry.path)
        elif entry.is_file(follow_symlinks=False):
            yield entry


def convert() -> None:
    if free_memory_gb() < NEEDED_MEMORY_GB:
        sys.exit(
            f"Only {free_memory_gb():.1f} GB of memory is free, but converting needs {NEEDED_MEMORY_GB} GB. "
            "Close other programs and run this again; the download is kept."
        )
    from ctranslate2.converters import TransformersConverter
    from transformers import WhisperTokenizerFast

    # The original has no tokenizer.json. Without one, faster-whisper would fetch another model's.
    WhisperTokenizerFast.from_pretrained(DOWNLOAD).save_pretrained(DOWNLOAD)
    shutil.rmtree(UNFINISHED, ignore_errors=True)
    TransformersConverter(
        DOWNLOAD,
        copy_files=["tokenizer.json", "preprocessor_config.json"],
        load_as_float16=True,  # half the memory
        low_cpu_mem_usage=True,
    ).convert(UNFINISHED, quantization="int8")
    os.replace(UNFINISHED, TARGET)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--clean", action="store_true", help="only delete an unfinished download")
    if parser.parse_args().clean:
        return clean()
    if os.path.isfile(os.path.join(TARGET, "model.bin")):
        clean()
        return print(f"Paza is ready in {TARGET}.")
    print("Downloading 3.2 GB …", flush=True)
    download()
    print("Converting …", flush=True)
    convert()
    clean()
    print(f"Done, and the original is deleted. Paza is ready in {TARGET}.")


if __name__ == "__main__":
    main()

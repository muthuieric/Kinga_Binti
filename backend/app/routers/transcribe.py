"""
Speech-to-text endpoint using faster-whisper (CTranslate2 INT8) on CPU.

Accepts an audio file (webm/ogg/wav/mp4) in multipart form data, runs
faster-whisper small quantized to INT8 in a worker thread, and returns the
transcribed text. The apps use /api/jobs/transcribe instead, which cannot time out.

The model (~80 MB INT8) is downloaded on first request and cached locally.

Languages: english, swahili, or auto. Maa is refused: the model does not write it down well enough, and
what it makes up instead would look like a narrator's words.
"""

from __future__ import annotations

import importlib.util
import logging
import os
import subprocess
import tempfile
import wave
from functools import lru_cache
from typing import Any, Dict, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from ..ai_worker import AIWorker

logger = logging.getLogger(__name__)

MAX_AUDIO_BYTES = 25 * 1024 * 1024
MAX_AUDIO_SECONDS = 10 * 60
FFMPEG_TIMEOUT_SECONDS = 120


class InvalidAudio(ValueError):
    """The upload is not audio that can be transcribed; the message is safe to show."""


router = APIRouter(prefix="/transcribe", tags=["Speech to Text"])
_worker = AIWorker("transcriber")

# ---------------------------------------------------------------------------
# Languages
# ---------------------------------------------------------------------------
_LANG_MAP: Dict[str, Optional[str]] = {
    "english": "en",
    "en": "en",
    "swahili": "sw",
    "sw": "sw",
    "auto": None,  # the model guesses
}
_MAA = {"maa", "mas", "maasai", "masai", "kimaa"}
# The apps know this sentence and translate it: frontend/src/shared/errors.ts.
MAA_REFUSED = "The app cannot turn spoken Maa into text yet. Please type the story."


def _known_language(language: Optional[str]) -> str:
    """The name as in _LANG_MAP. An unknown one must not end up as a guess of the model."""
    name = (language or "auto").lower().strip()
    if name in _MAA:
        raise InvalidAudio(MAA_REFUSED)
    if name not in _LANG_MAP:
        raise InvalidAudio("Unknown language: use english, swahili or auto.")
    return name


def check_language(language: Optional[str]) -> None:
    """For the routes: answers 400 before the recording is read."""
    try:
        _known_language(language)
    except InvalidAudio as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


# ---------------------------------------------------------------------------
# Lazy singleton loader
# ---------------------------------------------------------------------------
@lru_cache(maxsize=1)
def _load_model():
    """Load faster-whisper small (INT8, CTranslate2) on first call (cached forever)."""
    try:
        from faster_whisper import WhisperModel

        model_size = "small"
        device = "cuda" if os.environ.get("CUDA_VISIBLE_DEVICES") else "cpu"
        compute_type = "int8" if device == "cpu" else "float16"

        logger.info(
            "Loading faster-whisper model '%s' (device=%s, compute_type=%s) …",
            model_size, device, compute_type,
        )
        model = WhisperModel(
            model_size,
            device=device,
            compute_type=compute_type,
            cpu_threads=max(1, min(2, os.cpu_count() or 1)),
            num_workers=1,
        )
        logger.info("faster-whisper model ready on %s.", device)
        return model, device
    except ImportError as exc:
        raise RuntimeError(
            "faster-whisper not installed — cannot transcribe. "
            "Install with: pip install faster-whisper"
        ) from exc


def _check_availability() -> Dict[str, Any]:
    # find_spec does not import the package, which would take seconds.
    if importlib.util.find_spec("faster_whisper"):
        return {"available": True, "model": "faster-whisper-small-int8"}
    return {"available": False, "reason": "faster-whisper not installed"}


# ---------------------------------------------------------------------------
# Audio conversion (any format → wav via ffmpeg)
# ---------------------------------------------------------------------------
def _read_audio(audio_bytes: bytes):
    """The recording as 16 kHz mono samples between -1 and 1. Leaves no temporary files behind."""
    import numpy as np

    with tempfile.TemporaryDirectory(prefix="kb-audio-") as folder:
        source, wav = os.path.join(folder, "upload"), os.path.join(folder, "audio.wav")
        with open(source, "wb") as f:
            f.write(audio_bytes)
        try:
            subprocess.run(
                [
                    "ffmpeg", "-nostdin", "-y",
                    "-i", source,      # ffmpeg recognises the format by its content
                    "-ar", "16000",    # 16 kHz — faster-whisper requirement
                    "-ac", "1",        # mono
                    "-c:a", "pcm_s16le",
                    # A small compressed file can hold hours of audio: stop just past the limit.
                    "-t", str(MAX_AUDIO_SECONDS + 1),
                    "-f", "wav",
                    wav,
                ],
                check=True,
                capture_output=True,
                timeout=FFMPEG_TIMEOUT_SECONDS,
            )
        except FileNotFoundError as exc:
            raise RuntimeError("ffmpeg is not installed — cannot read audio.") from exc
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
            logger.warning("ffmpeg failed: %s", (exc.stderr or b"").decode(errors="replace")[-500:])
            raise InvalidAudio("The audio file could not be read.") from exc

        with wave.open(wav, "rb") as wf:
            if wf.getnframes() > MAX_AUDIO_SECONDS * wf.getframerate():
                raise InvalidAudio(f"Recordings can be at most {MAX_AUDIO_SECONDS // 60} minutes long.")
            samples = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
    if not samples.size:
        raise InvalidAudio("The recording is empty.")
    return samples.astype(np.float32) / 32768


# ---------------------------------------------------------------------------
# Core transcription (runs in the worker thread)
# ---------------------------------------------------------------------------
def _transcribe_sync(audio_bytes: bytes, language: Optional[str]) -> str:
    samples = _read_audio(audio_bytes)  # before the model, so that bad files fail fast
    model, _ = _load_model()
    # Samples instead of a file: some PyAV versions crash in faster-whisper's own decoder.
    segments, _ = model.transcribe(
        samples,
        language=language,           # None = auto-detect
        beam_size=1,                 # greedy decoding — much faster on CPU
        vad_filter=False,            # disabled: VAD adds latency on short clips
    )
    return "".join(segment.text for segment in segments).strip()


def transcribe_recording(audio_bytes: bytes, language: Optional[str]) -> Dict[str, Any]:
    lang_key = _known_language(language)
    return {
        "transcript": _transcribe_sync(audio_bytes, _LANG_MAP[lang_key]),
        "language": lang_key,
        "model": "faster-whisper-small-int8",
    }


def read_upload(audio: UploadFile) -> bytes:
    audio_bytes = audio.file.read(MAX_AUDIO_BYTES + 1)
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Audio files can be at most {MAX_AUDIO_BYTES // 1024 ** 2} MB.",
        )
    if not audio_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Audio file is empty.",
        )
    return audio_bytes


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@router.get("/status")
def transcribe_status() -> Dict[str, Any]:
    """Reports whether faster-whisper is available in this deployment."""
    return _check_availability()


@router.post("")
@router.post("/")
async def transcribe_audio(
    audio: UploadFile = File(..., description="Audio file (webm/ogg/wav/mp4)"),
    language: Optional[str] = Form(
        default="english",
        description="Source language: english | swahili | auto",
    ),
) -> Dict[str, Any]:
    """
    Transcribes uploaded audio using faster-whisper small (INT8). Answers 400 for Maa.

    Returns:
        { "transcript": str, "language": str, "model": str }
    """
    check_language(language)
    audio_bytes = await run_in_threadpool(read_upload, audio)
    try:
        return await _worker.run(transcribe_recording, audio_bytes, language)
    except InvalidAudio as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )
    except Exception:
        logger.exception("Transcription error")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Transcription failed. Please try again.",
        )

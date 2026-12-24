"""
Speech-to-text endpoint using faster-whisper (CTranslate2 INT8) on CPU.

Accepts an audio file (webm/ogg/wav/mp4) in multipart form data, runs
faster-whisper small quantized to INT8 in a thread pool, and returns the
transcribed text.

The model (~80 MB INT8) is downloaded on first request and cached locally.

Supported source languages (passed as the 'language' form field):
  english  → en
  swahili  → sw
  maa      → (no native faster-whisper support – falls back to auto-detect)
"""

from __future__ import annotations

import logging
import os
import subprocess
import tempfile
from functools import lru_cache
from typing import Any, Dict, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

logger = logging.getLogger(__name__)

MAX_AUDIO_BYTES = 25 * 1024 * 1024
MAX_AUDIO_SECONDS = 10 * 60


class InvalidAudio(ValueError):
    """The upload is not audio that can be transcribed; the message is safe to show."""


router = APIRouter(prefix="/transcribe", tags=["Speech to Text"])

# ---------------------------------------------------------------------------
# faster-whisper language map
# ---------------------------------------------------------------------------
_LANG_MAP: Dict[str, str] = {
    "english": "en",
    "en": "en",
    "swahili": "sw",
    "sw": "sw",
    "maa": None,   # faster-whisper has no Maa support – use auto-detect
    "auto": None,
}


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
    try:
        from faster_whisper import WhisperModel  # noqa: F401
        return {"available": True, "model": "faster-whisper-small-int8"}
    except ImportError:
        return {"available": False, "reason": "faster-whisper not installed"}


# ---------------------------------------------------------------------------
# Audio conversion helper (webm → wav via ffmpeg)
# ---------------------------------------------------------------------------
def _to_wav_path(audio_bytes: bytes, src_fmt: str = "webm") -> str:
    """Convert arbitrary audio bytes to 16 kHz mono WAV using ffmpeg.
    Returns the path to a temp WAV file (caller is responsible for cleanup)."""
    tmp_in = tempfile.NamedTemporaryFile(suffix=f".{src_fmt}", delete=False)
    tmp_in.write(audio_bytes)
    tmp_in_path = tmp_in.name
    tmp_in.close()

    tmp_out_path = tmp_in_path + ".wav"
    try:
        subprocess.run(
            [
                "ffmpeg", "-y",
                "-i", tmp_in_path,
                "-ar", "16000",   # 16 kHz — faster-whisper requirement
                "-ac", "1",       # mono
                # A small compressed file can hold hours of audio: stop just past the limit.
                "-t", str(MAX_AUDIO_SECONDS + 1),
                "-f", "wav",
                tmp_out_path,
            ],
            check=True,
            capture_output=True,
        )
        return tmp_out_path
    except subprocess.CalledProcessError as exc:
        if os.path.exists(tmp_out_path):
            os.unlink(tmp_out_path)
        logger.warning("ffmpeg conversion failed: %s", exc.stderr.decode(errors="replace"))
        raise InvalidAudio("The audio file could not be read.") from exc
    finally:
        os.unlink(tmp_in_path)


# ---------------------------------------------------------------------------
# Core transcription (runs in thread pool)
# ---------------------------------------------------------------------------
def _transcribe_sync(audio_bytes: bytes, language: Optional[str], content_type: str) -> str:
    import io
    import wave
    import numpy as np

    if "ogg" in content_type or "opus" in content_type:
        src_fmt = "ogg"
    elif "mp4" in content_type or "m4a" in content_type or "aac" in content_type:
        src_fmt = "mp4"
    elif "wav" in content_type:
        src_fmt = "wav"
    else:
        src_fmt = "webm"  # default from MediaRecorder

    wav_path = _to_wav_path(audio_bytes, src_fmt)

    try:
        with wave.open(wav_path, "rb") as wf:
            if wf.getnframes() > MAX_AUDIO_SECONDS * wf.getframerate():
                raise InvalidAudio(f"Recordings can be at most {MAX_AUDIO_SECONDS // 60} minutes long.")

        model, device = _load_model()

        # Read WAV as float32 numpy array — avoids PyAV/av.open entirely
        # (faster-whisper's decode_audio uses av.open() which crashes on
        #  some PyAV versions due to a metadata_errors kwarg mismatch).
        with wave.open(wav_path, "rb") as wf:
            n_channels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            n_frames = wf.getnframes()
            raw = wf.readframes(n_frames)

        dtype_map = {1: np.int8, 2: np.int16, 4: np.int32}
        dtype = dtype_map.get(sampwidth, np.int16)
        audio_array = np.frombuffer(raw, dtype=dtype).astype(np.float32)
        audio_array /= float(np.iinfo(dtype).max)

        if n_channels > 1:
            audio_array = audio_array.reshape(-1, n_channels).mean(axis=1)

        segments, info = model.transcribe(
            audio_array,
            language=language,           # None = auto-detect
            beam_size=1,                 # greedy decoding — much faster on CPU
            vad_filter=False,            # disabled: VAD adds latency on short clips
        )

        transcript = "".join(segment.text for segment in segments)
        return transcript.strip()
    finally:
        if os.path.exists(wav_path):
            os.unlink(wav_path)


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@router.get("/status")
async def transcribe_status() -> Dict[str, Any]:
    """Reports whether faster-whisper is available in this deployment."""
    return _check_availability()


@router.post("")
@router.post("/")
async def transcribe_audio(
    audio: UploadFile = File(..., description="Audio file (webm/ogg/wav/mp4)"),
    language: Optional[str] = Form(
        default="english",
        description="Source language: english | swahili | maa | auto",
    ),
) -> Dict[str, Any]:
    """
    Transcribes uploaded audio using faster-whisper small (INT8).

    Returns:
        { "transcript": str, "language": str, "model": str }
    """
    audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1)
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

    lang_key = (language or "auto").lower().strip()
    whisper_lang = _LANG_MAP.get(lang_key)  # None = auto-detect

    content_type = audio.content_type or "audio/webm"

    try:
        transcript = await run_in_threadpool(
            _transcribe_sync, audio_bytes, whisper_lang, content_type
        )
    except InvalidAudio as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )
    except Exception as exc:
        logger.exception("Transcription error")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Transcription failed: {exc}",
        )

    return {
        "transcript": transcript,
        "language": lang_key,
        "model": "faster-whisper-small-int8",
    }

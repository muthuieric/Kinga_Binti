"""
Speech-to-text with faster-whisper (CTranslate2, INT8) on CPU.

Accepts an audio file (webm/ogg/wav/mp4) in multipart form data and returns the transcribed text.
The apps use /api/jobs/transcribe instead, which cannot time out.

STT_MODEL in .env chooses the model:
  whisper-small       the default (~480 MB), downloaded on first use
  paza-whisper-turbo  Microsoft's Paza, trained on Kenyan speech; slower. Prepare it once with
                      backend/scripts/get_paza.py. Compare both with scripts/compare_stt_sw.py.

Languages: english, swahili, or auto. Maa is refused: neither model writes it down well enough, and
what they make up instead would look like a narrator's words.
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
from ..config import settings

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
# The model
# ---------------------------------------------------------------------------
# Name in STT_MODEL -> what faster-whisper loads: a size that it downloads, or a folder.
SPEECH_MODELS = {
    "whisper-small": "small",
    "paza-whisper-turbo": os.path.join(settings.TRANSLATION_CACHE_DIR, "paza-whisper-turbo-int8"),
}
# Paza goes on after the last word until it reaches the limit. faster-whisper takes that for a failure
# and tries again, more and more at random: 100 seconds longer for a clip, with a worse text at the end.
# So only its first, exact attempt counts.
MODEL_OPTIONS: Dict[str, Dict[str, Any]] = {"paza-whisper-turbo": {"temperature": 0.0}}


class SpeechUnavailable(RuntimeError):
    """This server cannot transcribe until someone changes its setup."""


def _check_setup() -> str:
    """What to load, or SpeechUnavailable. Loads nothing."""
    source = SPEECH_MODELS.get(settings.STT_MODEL)
    if source is None:
        raise SpeechUnavailable(f"STT_MODEL must be one of: {', '.join(SPEECH_MODELS)}.")
    # find_spec does not import the package, which would take seconds.
    if not importlib.util.find_spec("faster_whisper"):
        raise SpeechUnavailable("faster-whisper is not installed.")
    if os.path.isabs(source) and not os.path.isfile(os.path.join(source, "model.bin")):
        raise SpeechUnavailable(f"{settings.STT_MODEL} is not prepared. In backend/, run: python -m scripts.get_paza")
    return source


def _without_padding(features):
    """
    Whisper always works on 30 seconds: faster-whisper fills up shorter recordings with zeros, and
    those take as long as speech. This cuts them off again, but leaves 3 seconds of silence at the end.
    """
    import numpy as np

    used = np.flatnonzero(features.any(axis=0))
    end = (int(used[-1]) + 1 if used.size else 0) + 3 * 100  # 100 columns are a second
    return np.ascontiguousarray(features[:, : end + end % 2])


@lru_cache(maxsize=1)
def _load_model():
    """Loads the chosen model (INT8) on the first call and keeps it."""
    source = _check_setup()
    from faster_whisper import WhisperModel

    device = "cuda" if os.environ.get("CUDA_VISIBLE_DEVICES") else "cpu"
    compute_type = "int8" if device == "cpu" else "float16"
    logger.info("Loading %s (device=%s, compute_type=%s) …", settings.STT_MODEL, device, compute_type)
    model = WhisperModel(
        source,
        device=device,
        compute_type=compute_type,
        cpu_threads=max(1, min(settings.STT_CPU_THREADS, os.cpu_count() or 1)),
        num_workers=1,
    )
    if settings.STT_SHORT_WINDOW:
        encode = model.encode
        model.encode = lambda features: encode(_without_padding(features))
    logger.info("%s is ready.", settings.STT_MODEL)
    return model, device


def _check_availability() -> Dict[str, Any]:
    try:
        _check_setup()
    except SpeechUnavailable as exc:
        return {"available": False, "model": settings.STT_MODEL, "reason": str(exc)}
    return {"available": True, "model": settings.STT_MODEL}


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
        beam_size=max(1, settings.STT_BEAM_SIZE),
        vad_filter=settings.STT_VAD,  # skips silence
        **MODEL_OPTIONS.get(settings.STT_MODEL, {}),
    )
    return "".join(segment.text for segment in segments).strip()


def transcribe_recording(audio_bytes: bytes, language: Optional[str]) -> Dict[str, Any]:
    lang_key = _known_language(language)
    return {
        "transcript": _transcribe_sync(audio_bytes, _LANG_MAP[lang_key]),
        "language": lang_key,
        "model": settings.STT_MODEL,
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
    """Which speech model this server uses, and whether it is ready."""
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
    Transcribes uploaded audio with the model in STT_MODEL. Answers 400 for Maa.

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

import os
from pathlib import Path
from pydantic import BaseModel


def _load_dotenv(path: Path) -> None:
    """Minimal .env loader (no external dependency).

    Loads KEY=VALUE lines into os.environ without overriding variables that
    are already set. Only used for local development; production deployments
    should inject secrets via the environment / orchestrator secret store.
    """
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip("'\"")
        if key and key not in os.environ:
            os.environ[key] = value


# Repo-root .env (three levels up from this file), if present.
_REPO_ROOT = Path(__file__).resolve().parents[2]
_load_dotenv(_REPO_ROOT / ".env")


def _env_str(name: str, default: str) -> str:
    val = os.getenv(name)
    if val is None:
        return default
    # Strip inline comments and surrounding quotes/whitespace for .env values.
    val = val.split("#", 1)[0].strip().strip("'\"")
    return val if val != "" else default


def _env_int(name: str, default: int) -> int:
    raw = _env_str(name, str(default))
    try:
        return int(raw)
    except (TypeError, ValueError):
        return default


def _env_bool(name: str, default: bool) -> bool:
    raw = _env_str(name, "true" if default else "false").lower()
    return raw in ("1", "true", "yes", "on")


class Settings(BaseModel):
    PROJECT_NAME: str = "Kinga Binti"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api"

    # PostgreSQL. The app connects with the limited POSTGRES_APP_USER role; the owner
    # (POSTGRES_USER) is only used by app/setup_database.py. Passwords have no default.
    POSTGRES_HOST: str = _env_str("POSTGRES_HOST", "localhost")
    POSTGRES_PORT: int = _env_int("POSTGRES_PORT", 5432)
    POSTGRES_DB: str = _env_str("POSTGRES_DB", "narratives_meta")
    POSTGRES_USER: str = _env_str("POSTGRES_USER", "kingabinti_admin")
    POSTGRES_PASSWORD: str = _env_str("POSTGRES_PASSWORD", "")
    POSTGRES_APP_USER: str = _env_str("POSTGRES_APP_USER", "kingabinti_app")
    POSTGRES_APP_PASSWORD: str = _env_str("POSTGRES_APP_PASSWORD", "")

    # Signs consent events when they are written (see consent_log.py).
    CONSENT_SIGNING_KEY: str = _env_str("CONSENT_SIGNING_KEY", "")

    # Logins. The API does not start without a real secret (see security.check_settings).
    JWT_SECRET_KEY: str = _env_str("JWT_SECRET_KEY", "")
    ACCESS_TOKEN_MINUTES: int = _env_int("ACCESS_TOKEN_MINUTES", 15)
    REFRESH_TOKEN_DAYS: int = _env_int("REFRESH_TOKEN_DAYS", 14)
    # However often it is used, a login ends after this many days.
    SESSION_MAX_DAYS: int = _env_int("SESSION_MAX_DAYS", 30)
    # Anything but "development" counts as production: no public API docs, no generated samples,
    # and cookies only over HTTPS (browsers also accept http://localhost).
    IS_PRODUCTION: bool = _env_str("APP_ENV", "production") != "development"
    COOKIE_SECURE: bool = _env_bool(
        "AUTH_COOKIE_SECURE", _env_str("APP_ENV", "production") != "development"
    )
    # Web pages that may call the API. Never a wildcard, because cookies are allowed.
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in _env_str(
            "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
        ).split(",")
        if origin.strip()
    ]

    # Ethical Consent Requirement
    ENFORCE_STRICT_CONSENT: bool = True

    # Trial of online sources. Real ones are only asked if this is on; made-up examples always work.
    ONLINE_LIVE: bool = _env_bool("ONLINE_LIVE", False)
    YOUTUBE_API_KEY: str = _env_str("YOUTUBE_API_KEY", "")

    # What a story is about: "keywords", or "model" after scripts/topic_model.py has trained one.
    TOPIC_CLASSIFIER: str = _env_str("TOPIC_CLASSIFIER", "keywords")

    # English -> Maa Translation (NLLB + LoRA adapter)
    # The adapter is a PEFT LoRA on facebook/nllb-200-distilled-600M.
    # Nothing is downloaded or loaded at startup; see nlp/translator.py.
    TRANSLATOR_ENABLED: bool = _env_bool("TRANSLATOR_ENABLED", True)
    TRANSLATION_BASE_MODEL: str = _env_str(
        "TRANSLATION_BASE_MODEL", "facebook/nllb-200-distilled-600M"
    )
    TRANSLATION_ADAPTER_MODEL: str = _env_str(
        "TRANSLATION_ADAPTER_MODEL",
        "KnoxDevelopers/English-to-Maasai-language-translation-LoRA",
    )
    # Source/target language codes understood by the NLLB tokenizer.
    TRANSLATION_SRC_LANG: str = _env_str("TRANSLATION_SRC_LANG", "eng_Latn")
    TRANSLATION_TGT_LANG: str = _env_str("TRANSLATION_TGT_LANG", "mas_Latn")
    # "pytorch", or "ctranslate2" after scripts/get_fast_translator.py. See ENGINES in nlp/translator.py.
    TRANSLATION_ENGINE: str = _env_str("TRANSLATION_ENGINE", "pytorch")
    # How Maa output starts: "unk" (default), "none" or "mas_Latn". See MAA_TOKEN in nlp/translator.py.
    TRANSLATION_MAA_START: str = _env_str("TRANSLATION_MAA_START", "unk")
    # float32 is safest for output quality; use bfloat16 to roughly halve RAM use
    # on CPU-only machines. float16 is NOT recommended on CPU (slow/unsupported).
    TRANSLATION_DTYPE: str = _env_str("TRANSLATION_DTYPE", "float32")
    TRANSLATION_MAX_NEW_TOKENS: int = _env_int("TRANSLATION_MAX_NEW_TOKENS", 96)
    # CPU inference controls (important on low-RAM/no-GPU machines).
    # Lower values reduce heat, memory pressure, and hang risk.
    TRANSLATION_NUM_BEAMS: int = _env_int("TRANSLATION_NUM_BEAMS", 1)
    TRANSLATION_CPU_THREADS: int = _env_int("TRANSLATION_CPU_THREADS", 2)
    # Snapshot directory for the downloaded base model + adapter. Always absolute: relative
    # values start at the repo root, not at the folder the server was started from.
    TRANSLATION_CACHE_DIR: str = str(
        _REPO_ROOT / _env_str("TRANSLATION_CACHE_DIR", "backend/models")
    )

    # Speech to text: "whisper-small" or "paza-whisper-turbo" (see routers/transcribe.py).
    STT_MODEL: str = _env_str("STT_MODEL", "whisper-small")
    # The worker gives the memory of its models back after this long without a job. 0 keeps them.
    MODEL_IDLE_MINUTES: int = _env_int("MODEL_IDLE_MINUTES", 15)
    STT_CPU_THREADS: int = _env_int("STT_CPU_THREADS", 2)
    STT_BEAM_SIZE: int = _env_int("STT_BEAM_SIZE", 1)
    STT_VAD: bool = _env_bool("STT_VAD", True)  # skips silence
    # Works on the recorded part only, not on 30 seconds. See _without_padding in routers/transcribe.py.
    STT_SHORT_WINDOW: bool = _env_bool("STT_SHORT_WINDOW", True)

settings = Settings()


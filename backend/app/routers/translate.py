"""
English -> Maa translation endpoints backed by NLLB-200 + LoRA adapter.

The model is heavy (~3.5 GB on first download) and CPU inference is synchronous,
so translation runs in a thread pool and the model is loaded lazily on first use.
"""

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field, StringConstraints
from typing import Annotated, Any, Dict, List, Optional

from starlette.concurrency import run_in_threadpool

from ..nlp.translator import check_availability, get_translator

router = APIRouter(prefix="/translate", tags=["English to Maa Translation"])


TRANSLATE_MAX_CHARS = 2_000  # same as in frontend/src/shared/domain.ts

SourceText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=TRANSLATE_MAX_CHARS)
]


class TranslationRequest(BaseModel):
    text: SourceText = Field(..., description="Text to translate")
    source_language: Optional[str] = Field(
        default="english",
        description="Source language: 'english' (default) or 'swahili'",
    )
    target_language: Optional[str] = Field(
        default="maa",
        description="Target language: 'maa' (default), 'swahili', or 'english'",
    )
    max_new_tokens: Optional[int] = Field(
        default=None, ge=8, le=512, description="Cap on generated tokens"
    )


class BatchTranslationRequest(BaseModel):
    texts: List[SourceText] = Field(
        ..., min_length=1, max_length=20, description="Texts to translate (max 20 per request)"
    )
    source_language: Optional[str] = Field(
        default="english",
        description="Source language: 'english' (default) or 'swahili'",
    )
    target_language: Optional[str] = Field(
        default="maa",
        description="Target language: 'maa' (default), 'swahili', or 'english'",
    )


@router.get("/status")
async def translation_status() -> Dict[str, Any]:
    """
    Reports whether the English->Maa translator is usable in this deployment,
    including missing dependencies or a pending weights download.

    Useful for the frontend to show a "translation unavailable" notice instead of
    a failed request.
    """
    return check_availability()


@router.post("", include_in_schema=True)
@router.post("/", include_in_schema=False)
async def translate_text(request: TranslationRequest) -> Dict[str, Any]:
    """
    Translates English text into Maa using the community-trained LoRA adapter.

    The first call downloads the base model and adapter (~3.5 GB) and can take
    several minutes; subsequent calls take a few seconds on CPU.

    Note: the adapter was trained on a small parallel corpus (sacreBLEU 7.2,
    chrF++ 36.5). Output captures the meaning but may vary in spelling from
    standard orthography, so it should be reviewed by a Maa speaker before it is
    relied on for anything community-facing.
    """
    try:
        # get_translator() triggers a multi-GB download on first use, so it must
        # not run on the event loop.
        translator = await run_in_threadpool(get_translator)
        result = await run_in_threadpool(
            translator.translate,
            request.text,
            request.target_language,
            request.max_new_tokens,
            request.source_language,
        )
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Translation failed: {exc}",
        )

    if result.get("target_language") == "Maa":
        result["license"] = "cc-by-nc-4.0 (non-commercial use only)"
        result["review_recommended"] = True
    else:
        result["license"] = "NLLB-200 Open Model License"
        result["review_recommended"] = False
    return result


@router.post("/batch")
async def translate_batch(request: BatchTranslationRequest) -> Dict[str, Any]:
    """Translates several short texts across supported language pairs."""
    try:
        translator = await run_in_threadpool(get_translator)
        results = await run_in_threadpool(
            translator.translate_batch,
            request.texts,
            request.target_language,
            request.source_language,
        )
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Translation failed: {exc}",
        )

    return {
        "count": len(results),
        "results": results,
        "license": "cc-by-nc-4.0 (non-commercial use only)",
        "review_recommended": True,
    }

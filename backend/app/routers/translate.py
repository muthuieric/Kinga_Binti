"""
Translation requests, and whether translation works on this server.

The translations themselves are jobs (/api/jobs/translate): they cannot time out, each user can have
only a few at a time, and only the worker process holds the model.
"""

from typing import Annotated, Any, Dict, List, Optional

from fastapi import APIRouter
from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from ..nlp.translator import check_availability
from ..schemas import no_null_characters

router = APIRouter(prefix="/translate", tags=["Translation"])

TRANSLATE_MAX_CHARS = 2_000  # same as in frontend/src/shared/domain.ts

SourceText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=TRANSLATE_MAX_CHARS),
    AfterValidator(no_null_characters),
]
LanguageName = Annotated[str, StringConstraints(pattern=r"^\w{0,20}$")]


class TranslationRequest(BaseModel):
    text: SourceText = Field(..., description="Text to translate")
    source_language: Optional[LanguageName] = Field(
        default="english",
        description="Source language: 'english' (default) or 'swahili'",
    )
    target_language: Optional[LanguageName] = Field(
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
    source_language: Optional[LanguageName] = Field(
        default="english",
        description="Source language: 'english' (default) or 'swahili'",
    )
    target_language: Optional[LanguageName] = Field(
        default="maa",
        description="Target language: 'maa' (default), 'swahili', or 'english'",
    )


@router.get("/status")
def translation_status() -> Dict[str, Any]:
    """
    Reports whether the English->Maa translator is usable in this deployment,
    including missing dependencies or a pending weights download.

    Useful for the frontend to show a "translation unavailable" notice instead of
    a failed request.
    """
    return check_availability()

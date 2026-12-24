import threading
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import AfterValidator, BaseModel, BeforeValidator, Field, StringConstraints

from ..database import add_lexicon_term as save_term, get_lexicon_terms
from ..nlp.classifier import classifier_engine
from ..schemas import no_null_characters
from ..security import CurrentUser

router = APIRouter(prefix="/lexicon", tags=["Cultural & Dialect Lexicon"])

_reload_lock = threading.Lock()


def load_added_terms() -> None:
    """Makes the classifier use the terms stored in PostgreSQL. Called at startup and after changes."""
    with _reload_lock:  # so that an older list never replaces a newer one
        classifier_engine.use_added_terms(get_lexicon_terms())


def _lower(value):
    return value.strip().lower() if isinstance(value, str) else value


def _text(min_length: int, max_length: int):
    return Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=min_length, max_length=max_length),
        AfterValidator(no_null_characters),
    ]


class NewLexiconTerm(BaseModel):
    language: Annotated[Literal["english", "maa", "swahili"], BeforeValidator(_lower)] = Field(..., description="'English', 'Maa' or 'Swahili'")
    category: Annotated[str, BeforeValidator(_lower)] = Field(..., description="'fgm', 'child_marriage', or 'advocacy_challenge'")
    term: _text(2, 100)
    meaning: _text(3, 300)
    weight: float = Field(default=0.85, ge=0.1, le=1.0)

@router.get("")
async def get_trilingual_lexicon():
    """
    Returns the comprehensive English, Maa and Swahili discourse lexicons for qualitative researchers.
    Covers female circumcision rites, early betrothal terminology, and counter-narrative advocacy markers.
    """
    lexicon = classifier_engine.lexicon
    return {
        "english": {
            "language_family": "Germanic (Indo-European)",
            "region": "Global",
            "categories": lexicon["english"],
            "total_terms": sum(len(terms) for terms in lexicon["english"].values())
        },
        "maa": {
            "language_family": "Southern Nilotic",
            "region": "Narok & Kajiado Counties",
            "categories": lexicon["maa"],
            "total_terms": sum(len(terms) for terms in lexicon["maa"].values())
        },
        "swahili": {
            "language_family": "Bantu (Niger-Congo)",
            "region": "National & Regional Lingua Franca",
            "categories": lexicon["swahili"],
            "total_terms": sum(len(terms) for terms in lexicon["swahili"].values())
        }
    }

@router.post("/term", status_code=status.HTTP_201_CREATED)
def add_lexicon_term(new_term: NewLexiconTerm, user: CurrentUser):
    """
    Registers a new field dialect marker identified during qualitative community interviews.
    Stored in PostgreSQL and used for every analysis from now on; earlier analyses stay as they are.
    """
    built_in_and_added = classifier_engine.lexicon[new_term.language]
    if new_term.category not in built_in_and_added:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Category must be one of: {list(built_in_and_added)}"
        )

    known = {t["term"].lower() for t in built_in_and_added[new_term.category]}
    is_new = new_term.term.lower() not in known and save_term(new_term.model_dump(), user)
    load_added_terms()
    if not is_new:
        return {
            "status": "already_exists",
            "message": f"Term '{new_term.term}' is already catalogued."
        }

    return {
        "status": "created",
        "message": f"Term '{new_term.term}' successfully registered in {new_term.language} {new_term.category} lexicon.",
        "term": {
            "term": new_term.term,
            "meaning": new_term.meaning,
            "weight": new_term.weight
        }
    }


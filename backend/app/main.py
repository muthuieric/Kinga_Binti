from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import logging

from .config import settings
from .body_limit import BodySizeLimitMiddleware
from .no_store import NoStoreMiddleware
from .database import StorageError, close_pool, open_pool, ping
from .security import CurrentUser, check_access, check_settings

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("main")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Without PostgreSQL the API must not start: open_pool() raises after 30 seconds.
    logger.info("Initializing Kinga Binti Narrative Detection API...")
    check_settings()
    open_pool()
    lexicon_router.load_added_terms()
    yield
    close_pool()
    logger.info("Shutting down API services.")

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="FastAPI backend for detecting harmful practice narratives in rural Kenya (Narok and Kajiado Counties).",
    lifespan=lifespan,
    # Refuses every route that is not listed in security.py.
    dependencies=[Depends(check_access)],
    # The docs pages bypass that check, so they exist in development only.
    **({"openapi_url": None} if settings.IS_PRODUCTION else {}),
)


@app.exception_handler(StorageError)
async def storage_unavailable(request: Request, exc: StorageError):
    logger.error("Storage failure on %s: %s", request.url.path, exc)
    return JSONResponse({"detail": "Stored narratives could not be read or saved. Please try again later."}, 503)


# Added before CORS so that browsers can read its error replies too.
app.add_middleware(BodySizeLimitMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Authorization", "Content-Type"],
)

# Added last, so that it also marks the replies of the two above.
app.add_middleware(NoStoreMiddleware)

from .routers import auth, narratives, export, stats, reviews, ethics, lexicon_router, translate, transcribe, jobs_router, online

# Include API v1 Routers
app.include_router(auth.router, prefix=settings.API_V1_STR)
app.include_router(narratives.router, prefix=settings.API_V1_STR)
app.include_router(export.router, prefix=settings.API_V1_STR)
app.include_router(stats.router, prefix=settings.API_V1_STR)
app.include_router(reviews.router, prefix=settings.API_V1_STR)
app.include_router(ethics.router, prefix=settings.API_V1_STR)
app.include_router(lexicon_router.router, prefix=settings.API_V1_STR)
app.include_router(translate.router, prefix=settings.API_V1_STR)
app.include_router(transcribe.router, prefix=settings.API_V1_STR)
app.include_router(jobs_router.router, prefix=settings.API_V1_STR)
app.include_router(online.router, prefix=settings.API_V1_STR)

from .routers.filters import RecordFilters
from .schemas import NewNarrative, SubmitResponse
from fastapi import Query, Response

from .nlp.translator import check_availability as _check_translation


def _translation_summary() -> dict:
    """Compact translation capability report for the health endpoint.

    Never raises: if the translator stack is missing, health must still succeed.
    """
    try:
        report = _check_translation()
        return {
            "available": report.get("available", False),
            "base_model": report.get("base_model"),
            "adapter_model": report.get("adapter_model"),
            "weights_present": report.get("weights_present", False),
            "reason": report.get("reason"),
        }
    except Exception as exc:  # pragma: no cover - defensive
        return {"available": False, "reason": f"Translator check failed: {exc}"}


# Backward-compatibility routes matching original paper specification (Figure 3 and Figure 4)
@app.post("/submit", response_model=SubmitResponse, status_code=201, tags=["Paper Compatibility"])
def submit_legacy(submission: NewNarrative, user: CurrentUser, response: Response):
    return narratives.submit_narrative(submission, user, response)

@app.get("/export", tags=["Paper Compatibility"])
def export_legacy(
    user: CurrentUser,
    filters: RecordFilters,
    format: str = Query("json", pattern="^(json|csv)$"),
    include_text: bool = False,
    include_synthetic: bool = False,
):
    return export.export_data(user, filters, format, include_text, include_synthetic)

@app.get("/api/health/ready", tags=["Health"])
def readiness_check():
    """200 only while PostgreSQL answers; used by the container health check."""
    ping()
    return {"status": "ready"}

@app.get("/health", tags=["Health"])
@app.get("/api/health", tags=["Health"])
async def health_check():
    return {
        "status": "online",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "trilingual_support": ["English", "Swahili", "Maa"],
        "counties_targeted": ["Narok", "Kajiado"],
        "objectives": {
            "O1_trilingual_nlp": "Active (Keyword Lexicon)",
            "O2_qualitative_validation": "Active (CBO Export & Annotation Matching)",
            "O3_ethical_model": "Active (Strict Consent Gated)"
        },
        "translation": _translation_summary()
    }

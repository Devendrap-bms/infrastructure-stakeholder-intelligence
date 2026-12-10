"""API routes for ML Service.

Implements endpoints per SHARED_CONTRACTS.md §6:
- GET /health
- POST /detect-language
- POST /classify
- POST /extract
- POST /analyze
"""

import logging
import hmac
import os
import platform

import torch
from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import JSONResponse

from app.model_service import (
    ModelNotReadyError,
    analyze,
    classify,
    detect_language,
    extract_entities,
    ModelStatus,
    initialize_models,
)
from app.schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    ClassifyRequest,
    ClassifyResponse,
    DetectLanguageRequest,
    DetectLanguageResponse,
    ErrorResponse,
    ExtractRequest,
    ExtractResponse,
    LanguageCode,
)

router = APIRouter()
logger = logging.getLogger(__name__)


def require_service_auth(authorization: str | None = Header(default=None)) -> None:
    """Require the shared service key for inference endpoints."""
    expected_key = os.environ.get("ML_SERVICE_API_KEY")
    if not expected_key:
        raise HTTPException(
            status_code=503,
            detail="ML service authentication is not configured",
        )

    scheme, separator, supplied_key = (authorization or "").partition(" ")
    if (
        not separator
        or scheme.lower() != "bearer"
        or not supplied_key
        or not hmac.compare_digest(
            supplied_key.encode("utf-8"),
            expected_key.encode("utf-8"),
        )
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing service credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )


# Initialize models at module load
_initialize_error = None
try:
    initialize_models()
except Exception as e:
    _initialize_error = str(e)


# ============================================================================
# GET /health
# ============================================================================
@router.get("/health", response_model=dict)
def health() -> dict:
    """
    Health check endpoint.

    Returns service status and model readiness.
    Models are loaded at startup.
    """
    models_loaded = all([
        ModelStatus.CLASSIFICATION_MODEL,
        ModelStatus.LID_MODEL,
        ModelStatus.EXTRACTION_MODEL,
    ])

    # Return list of loaded models
    loaded_models = []
    if ModelStatus.CLASSIFICATION_MODEL:
        loaded_models.append(ModelStatus.CLASSIFICATION_MODEL_NAME or "classification")
    if ModelStatus.LID_MODEL:
        loaded_models.append("lid")
    if ModelStatus.EXTRACTION_MODEL:
        loaded_models.append("ner")

    # Get actual device based on CUDA availability
    device = "cuda:0" if torch.cuda.is_available() else "cpu"

    return {
        "status": "ok" if models_loaded else "degraded",
        "service": "ml-service",
        "python": platform.python_version(),
        "torch": torch.__version__,
        "cuda_available": torch.cuda.is_available(),
        "gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
        "vram_gb": round(torch.cuda.get_device_properties(0).total_memory / 1e9, 2) if torch.cuda.is_available() else None,
        "models_loaded": ModelStatus.CLASSIFICATION_MODEL,
        "models": loaded_models,
        "device": device,
    }


# ============================================================================
# POST /detect-language
# ============================================================================
@router.post(
    "/detect-language",
    response_model=DetectLanguageResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid request"},
        422: {"model": ErrorResponse, "description": "Validation error"},
        503: {"model": ErrorResponse, "description": "Model not ready"},
    },
)
def detect_language_endpoint(
    request: DetectLanguageRequest,
    _: None = Depends(require_service_auth),
) -> DetectLanguageResponse:
    """Detect language of input text."""
    # LID is always available via heuristic detection
    try:
        return detect_language(request.text)
    except Exception as e:
        return JSONResponse(
            status_code=503,
            content={
                "error": "Language detection failed",
                "details": str(e)
            }
        )


# ============================================================================
# POST /classify
# ============================================================================
@router.post(
    "/classify",
    response_model=ClassifyResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid request"},
        422: {"model": ErrorResponse, "description": "Validation error"},
        503: {"model": ErrorResponse, "description": "Model not ready"},
    },
)
def classify_endpoint(
    request: ClassifyRequest,
    _: None = Depends(require_service_auth),
) -> ClassifyResponse:
    """Classify texts into infrastructure stakeholder categories.

    Uses keyword-based fallback when trained model not loaded.
    """
    results = []
    for text, language in zip(request.texts, request.languages or [None] * len(request.texts)):
        try:
            result = classify(text, language)
            results.append(result)
        except ModelNotReadyError as e:
            raise HTTPException(status_code=503, detail=str(e)) from e
        except Exception as e:
            logger.exception("Classification request failed")
            raise HTTPException(
                status_code=500,
                detail="Classification request failed",
            ) from e

    return ClassifyResponse(results=results)


# ============================================================================
# POST /extract
# ============================================================================
@router.post(
    "/extract",
    response_model=ExtractResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid request"},
        422: {"model": ErrorResponse, "description": "Validation error"},
        503: {"model": ErrorResponse, "description": "Model not ready"},
    },
)
def extract_endpoint(
    request: ExtractRequest,
    _: None = Depends(require_service_auth),
) -> ExtractResponse:
    """Extract entities from texts using pattern-based extraction.

    Entity extraction is available via pattern matching.
    Full NER model available for fine-tuned scenarios.
    """
    # Entity extraction is available via pattern-based methods
    results = []
    for text, language in zip(request.texts, request.languages or [None] * len(request.texts)):
        try:
            result = extract_entities(text, language)
            results.append(result)
        except Exception as e:
            logger.exception("Entity extraction request failed")
            raise HTTPException(
                status_code=500,
                detail="Entity extraction request failed",
            ) from e

    return ExtractResponse(results=results)


# ============================================================================
# POST /analyze
# ============================================================================
@router.post(
    "/analyze",
    response_model=AnalyzeResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid request"},
        422: {"model": ErrorResponse, "description": "Validation error"},
        503: {"model": ErrorResponse, "description": "Model not ready"},
    },
)
def analyze_endpoint(
    request: AnalyzeRequest,
    _: None = Depends(require_service_auth),
) -> AnalyzeResponse:
    """Combined analysis: language detection + classification + entity extraction.

    Uses keyword-based fallback when trained model not loaded.
    """
    results = []
    for text, language in zip(request.texts, request.languages or [None] * len(request.texts)):
        try:
            result = analyze(text, language)
            results.append(result)
        except ModelNotReadyError as e:
            raise HTTPException(status_code=503, detail=str(e)) from e
        except Exception as e:
            logger.exception("Analysis request failed")
            raise HTTPException(
                status_code=500,
                detail="Analysis request failed",
            ) from e

    return AnalyzeResponse(results=results)
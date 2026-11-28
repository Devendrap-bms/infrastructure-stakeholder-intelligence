"""API routes for ML Service.

Implements endpoints per SHARED_CONTRACTS.md §6:
- GET /health
- POST /detect-language
- POST /classify
- POST /extract
- POST /analyze
"""

import platform

import torch
from fastapi import APIRouter
from fastapi.responses import JSONResponse

from app.model_service import (
    ModelNotReadyError,
    analyze,
    classify,
    detect_language,
    extract_entities,
    ModelStatus,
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


# ============================================================================
# GET /health
# ============================================================================
@router.get("/health", response_model=dict)
def health() -> dict:
    """
    Health check endpoint.

    Returns service status and model readiness.
    Models are NOT loaded in Phase 0-3 (implementation pending).

    Per SHARED_CONTRACTS.md §6.1:
    - models_loaded: true only when all models ready
    - models: array of loaded model identifiers
    """
    models_loaded = all([
        ModelStatus.LID_MODEL,
        ModelStatus.CLASSIFICATION_MODEL,
        ModelStatus.EXTRACTION_MODEL,
    ])

    # Return list of loaded models per SHARED_CONTRACTS.md format
    if models_loaded:
        loaded_models = ["mbert", "xlm-r"]
    else:
        loaded_models = []

    # Get actual device based on CUDA availability
    device = "cuda:0" if torch.cuda.is_available() else "cpu"

    return {
        "status": "ok",
        "service": "ml-service",
        "python": platform.python_version(),
        "torch": torch.__version__,
        "cuda_available": torch.cuda.is_available(),
        "models_loaded": models_loaded,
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
def detect_language_endpoint(request: DetectLanguageRequest) -> DetectLanguageResponse:
    """Detect language of input text."""
    if not ModelStatus.LID_MODEL:
        return JSONResponse(
            status_code=503,
            content={
                "error": "Language detection model not ready",
                "details": "Model is not loaded. Please check /health for model status."
            }
        )
    return detect_language(request.text)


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
def classify_endpoint(request: ClassifyRequest) -> ClassifyResponse:
    """Classify texts into infrastructure stakeholder categories."""
    if not ModelStatus.CLASSIFICATION_MODEL:
        return JSONResponse(
            status_code=503,
            content={
                "error": "Classification model not ready",
                "details": "Model is not loaded. Please check /health for model status."
            }
        )

    results = []
    for text, language in zip(request.texts, request.languages or [None] * len(request.texts)):
        try:
            result = classify(text, language)
            results.append(result)
        except ModelNotReadyError:
            return JSONResponse(
                status_code=503,
                content={
                    "error": "Classification model not ready",
                    "details": "Model is not loaded. Please check /health for model status."
                }
            )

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
def extract_endpoint(request: ExtractRequest) -> ExtractResponse:
    """Extract entities from texts."""
    if not ModelStatus.EXTRACTION_MODEL:
        return JSONResponse(
            status_code=503,
            content={
                "error": "Entity extraction model not ready",
                "details": "Model is not loaded. Please check /health for model status."
            }
        )

    results = []
    for text, language in zip(request.texts, request.languages or [None] * len(request.texts)):
        try:
            result = extract_entities(text, language)
            results.append(result)
        except ModelNotReadyError:
            return JSONResponse(
                status_code=503,
                content={
                    "error": "Entity extraction model not ready",
                    "details": "Model is not loaded. Please check /health for model status."
                }
            )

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
def analyze_endpoint(request: AnalyzeRequest) -> AnalyzeResponse:
    """Combined analysis: language detection + classification + entity extraction."""
    if not all([
        ModelStatus.LID_MODEL,
        ModelStatus.CLASSIFICATION_MODEL,
        ModelStatus.EXTRACTION_MODEL,
    ]):
        missing = []
        if not ModelStatus.LID_MODEL:
            missing.append("language detection")
        if not ModelStatus.CLASSIFICATION_MODEL:
            missing.append("classification")
        if not ModelStatus.EXTRACTION_MODEL:
            missing.append("entity extraction")
        return JSONResponse(
            status_code=503,
            content={
                "error": "Models not ready",
                "details": f"Missing models: {', '.join(missing)}. Please check /health for model status."
            }
        )

    results = []
    for text, language in zip(request.texts, request.languages or [None] * len(request.texts)):
        try:
            result = analyze(text, language)
            results.append(result)
        except ModelNotReadyError:
            return JSONResponse(
                status_code=503,
                content={
                    "error": "Analysis model not ready",
                    "details": "Model is not loaded. Please check /health for model status."
                }
            )

    return AnalyzeResponse(results=results)
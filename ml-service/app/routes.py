"""API routes for ML Service.

Implements endpoints per SHARED_CONTRACTS.md §6:
- GET /health
- POST /detect-language
- POST /classify
- POST /extract
- POST /extract-text
- POST /analyze
"""

import logging
import hmac
import os
import platform

import torch
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import JSONResponse

from app.model_service import (
    ModelNotReadyError,
    analyze,
    classify,
    detect_language,
    extract_document_intelligence,
    extract_entities,
    ModelStatus,
    initialize_models,
)
from app.similarity import compute_similarity, is_similarity_model_ready
from app.translator import is_translator_ready, translate_text
from app.qa_service import answer_project_question, is_qa_model_ready
from app.schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    ClassifyRequest,
    ClassifyResponse,
    DetectLanguageRequest,
    DetectLanguageResponse,
    DocumentIntelligenceRequest,
    DocumentIntelligenceResponse,
    ErrorResponse,
    ExtractRequest,
    ExtractResponse,
    ExtractTextRequest,
    ExtractTextResponse,
    LanguageCode,
    QARequest,
    QAResponse,
    SimilarityRequest,
    SimilarityResponse,
    TranslateRequest,
    TranslateResponse,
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


# Initialize models at module load (loads trained checkpoints if present unless ML_DISABLE_TRAINED_MODELS=1)
_initialize_error = None
try:
    initialize_models(load_trained=True)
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
    ])

    # Return list of loaded models
    loaded_models = []
    if ModelStatus.CLASSIFICATION_MODEL:
        loaded_models.append(ModelStatus.CLASSIFICATION_MODEL_NAME or "classification")
    if ModelStatus.CONCERN_12CLASS_MODEL:
        loaded_models.append(ModelStatus.CONCERN_12CLASS_MODEL_NAME or "concern_12class")
    if ModelStatus.URGENCY_MODEL:
        loaded_models.append(ModelStatus.URGENCY_MODEL_NAME or "urgency")
    if ModelStatus.LID_MODEL:
        loaded_models.append(ModelStatus.LID_MODEL_NAME or "lid")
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
        "translator_ready": is_translator_ready(),
        "qa_model_ready": is_qa_model_ready(),
        "similarity_model_ready": is_similarity_model_ready(),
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


# ============================================================================
# POST /extract-text - Document text extraction endpoint
# ============================================================================
@router.post(
    "/extract-text",
    response_model=ExtractTextResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid request"},
        422: {"model": ErrorResponse, "description": "Validation error"},
        500: {"model": ErrorResponse, "description": "Extraction failed"},
    },
)
async def extract_text_endpoint(
    payload: ExtractTextRequest,
    _: None = Depends(require_service_auth),
) -> ExtractTextResponse:
    """Extract text from PDF, DOCX, or TXT files.

    Uses pypdf for PDF, python-docx for DOCX, standard Python for TXT.
    Returns extracted text with page numbers and passage information.
    """
    import base64

    file_content_b64 = payload.file_content
    file_type = payload.file_type
    file_info = payload.file_info

    # Decode base64 content
    try:
        file_content = base64.b64decode(file_content_b64, validate=True)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid base64 content: {e}")

    # Validate file size (< 50MB)
    if len(file_content) > 50 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 50MB limit")

    try:
        # Determine extraction method based on file type
        if file_type == "application/pdf":
            from app.extractors.pdf_extractor import extract_pdf_text
            result = extract_pdf_text(file_content, file_info)
        elif file_type in ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"):
            from app.extractors.docx_extractor import extract_docx_text
            result = extract_docx_text(file_content, file_info)
        elif file_type in ("text/plain", "txt"):
            from app.extractors.txt_extractor import extract_txt_text
            result = extract_txt_text(file_content, file_info)
        else:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file type: {file_type}. Supported: PDF, DOCX, TXT",
            )

        return ExtractTextResponse(
            text=result["full_text"],
            chunks=result["chunks"],
            metadata=result["metadata"],
            extraction_method=result["extraction_method"],
        )

    except HTTPException:
        raise
    except ImportError as e:
        logger.exception("Extraction library not available")
        raise HTTPException(
            status_code=500,
            detail=f"Extraction library not available: {str(e)}",
        )
    except Exception as e:
        logger.exception("Text extraction failed")
        raise HTTPException(
            status_code=500,
            detail=f"Text extraction failed: {str(e)}",
        )


# ============================================================================
# POST /similarity - Multilingual semantic similarity & duplicate detection
# ============================================================================
@router.post(
    "/similarity",
    response_model=SimilarityResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Unauthorized"},
        422: {"model": ErrorResponse, "description": "Validation error"},
    },
)
def similarity_endpoint(
    payload: SimilarityRequest,
    _: None = Depends(require_service_auth),
) -> SimilarityResponse:
    """Compute multilingual similarity scores and duplicate detection."""
    result = compute_similarity(
        query_text=payload.query_text,
        candidates=payload.candidates,
        query_language=payload.query_language.value if payload.query_language else None,
        candidate_languages=[
            c.value if c else None for c in (payload.candidate_languages or [])
        ] or None,
        duplicate_threshold=payload.duplicate_threshold,
    )
    return SimilarityResponse(**result)


# ============================================================================
# POST /document-intelligence - Structured document intelligence extraction
# ============================================================================
@router.post(
    "/document-intelligence",
    response_model=DocumentIntelligenceResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Unauthorized"},
        422: {"model": ErrorResponse, "description": "Validation error"},
    },
)
def document_intelligence_endpoint(
    payload: DocumentIntelligenceRequest,
    _: None = Depends(require_service_auth),
) -> DocumentIntelligenceResponse:
    """Extract structured facts, risks, mitigations, budgets, timelines, and regulatory items from document chunks."""
    return extract_document_intelligence(
        chunks=payload.chunks,
        document_type=payload.document_type,
    )


# ============================================================================
# POST /translate - Multilingual translation (te, te-Latn, kn, kn-Latn <-> en)
# ============================================================================
@router.post(
    "/translate",
    response_model=TranslateResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Unauthorized"},
        422: {"model": ErrorResponse, "description": "Validation error"},
    },
)
def translate_endpoint(
    payload: TranslateRequest,
    _: None = Depends(require_service_auth),
) -> TranslateResponse:
    """Translate text between supported languages while preserving original meaning."""
    result = translate_text(
        text=payload.text,
        source_language=payload.source_language.value,
        target_language=payload.target_language.value,
    )
    return TranslateResponse(**result)


# ============================================================================
# POST /qa - Project-aware RAG + Generative Q&A
# ============================================================================
@router.post(
    "/qa",
    response_model=QAResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Unauthorized"},
        422: {"model": ErrorResponse, "description": "Validation error"},
        503: {"model": ErrorResponse, "description": "Q&A model unavailable"},
    },
)
def qa_endpoint(
    payload: QARequest,
    _: None = Depends(require_service_auth),
) -> QAResponse:
    """Answer citizen questions using semantic RAG and grounded generation."""
    try:
        result = answer_project_question(payload.model_dump())
        return QAResponse(**result)
    except Exception as e:
        logger.exception("Q&A request failed")
        raise HTTPException(
            status_code=503,
            detail=f"Q&A generation failed: {str(e)}",
        ) from e
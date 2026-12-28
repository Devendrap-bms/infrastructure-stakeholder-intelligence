"""ML Service API for Infrastructure Stakeholder Intelligence.

Provides endpoints for:
- Language detection (/detect-language)
- Concern classification (/classify)
- Entity extraction (/extract)
- Combined analysis (/analyze)
- Text extraction (/extract-text) - PDF/DOCX/TXT processing

Phase 0-3: Models NOT loaded, inference endpoints return keyword-based fallback.
Phase 4+: Models will be loaded here.

Architecture:
- app/schemas.py: Pydantic request/response models
- app/routes.py: API route handlers
- app/model_service.py: Model interface abstraction
- app/extractors/pdf_extractor.py: PDF text extraction
- app/extractors/docx_extractor.py: DOCX text extraction
- app/extractors/txt_extractor.py: Plain text extraction
"""

import asyncio
import platform
from contextlib import asynccontextmanager

import torch
from fastapi import FastAPI

from app.routes import router


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    """Lifespan context manager for startup/shutdown events."""
    print(f"[ML Service] Starting...")
    print(f"[ML Service] Python: {platform.python_version()}")
    print(f"[ML Service] PyTorch: {torch.__version__}")
    print(f"[ML Service] CUDA: {torch.cuda.is_available()}")
    yield


app = FastAPI(
    title="Infrastructure Stakeholder Intelligence ML Service",
    description="""
    ML Service API for infrastructure stakeholder analysis.

    **Note:** In Phase 0-3, this service uses keyword-based fallback and pattern-based
    extraction (no trained models loaded).

    Supported languages: en, te, te-Latn, kn, kn-Latn

    **Text Extraction** - PDF, DOCX, TXT extraction uses free/open-source libraries:
    - pypdf (via `pypdf` package) for PDF text extraction
    - python-docx for DOCX text extraction
    - Standard Python for TXT files
    """,
    version="1.0.0",
    lifespan=lifespan,
)

app.include_router(router)
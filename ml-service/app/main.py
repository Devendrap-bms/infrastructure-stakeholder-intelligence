"""ML Service API for Infrastructure Stakeholder Intelligence.

Provides endpoints for:
- Language detection (/detect-language)
- Concern classification (/classify)
- Entity extraction (/extract)
- Combined analysis (/analyze)

Phase 0-3: Models NOT loaded, inference endpoints return 503.
Phase 4+: Models will be loaded here.

Architecture:
- app/schemas.py: Pydantic request/response models
- app/routes.py: API route handlers
- app/model_service.py: Model interface abstraction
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

    **Note:** In Phase 0-3, inference endpoints return 503 (models not loaded).
    Models are implemented in Phase 3 after data labeling and training.

    Supported languages: en, te, te-Latn, kn, kn-Latn
    """,
    version="0.1.0",
    lifespan=lifespan,
)

app.include_router(router)
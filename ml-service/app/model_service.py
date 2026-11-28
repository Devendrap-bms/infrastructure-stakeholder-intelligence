"""Model service interface for ML inference.

This module provides a clean interface for model loading and inference.
Currently no models are loaded - inference endpoints will return 503.

Models will be implemented in Phase 3 after:
- LID model training (Bhasha-Abhijnaanam data)
- Transliteration model (Dakshina data)
- NER model (Naamapadam data) - TODO: PROJECT entity type needs annotation
- Classification model - TODO: BBMP/GHMC data needs labeling

Ownership: Devendra (model development, training, evaluation, inference, ML service)
           Dev 1 (Coordinator) - integration support
           Dev 2 (Akshay) - dataset research and preparation only
"""

from enum import Enum
from typing import Optional

from app.schemas import (
    AnalyzeResult,
    ClassificationResult,
    DetectLanguageResponse,
    EntityExtraction,
    LanguageCode,
)


class ModelStatus:
    """Tracks model loading status."""
    LID_MODEL: bool = False
    CLASSIFICATION_MODEL: bool = False
    EXTRACTION_MODEL: bool = False


class ModelNotReadyError(Exception):
    """Raised when a model is not loaded and ready for inference."""
    pass


def detect_language(text: str, language: Optional[LanguageCode] = None) -> DetectLanguageResponse:
    """
    Detect language of input text.

    Args:
        text: Input text to analyze
        language: Optional language hint (for future use)

    Returns:
        DetectLanguageResponse with language, confidence, script

    Raises:
        ModelNotReadyError: If LID model not loaded
    """
    if not ModelStatus.LID_MODEL:
        raise ModelNotReadyError("Language detection model not loaded")

    # Future implementation will use Bhasha-Abhijnaanam trained model
    raise NotImplementedError("LID model implementation pending")


def classify(text: str, language: Optional[LanguageCode] = None) -> ClassificationResult:
    """
    Classify text into infrastructure stakeholder categories.

    Args:
        text: Input text to classify
        language: Optional language hint

    Returns:
        ClassificationResult with category, confidence, optional subcategory

    Raises:
        ModelNotReadyError: If classification model not loaded
    """
    if not ModelStatus.CLASSIFICATION_MODEL:
        raise ModelNotReadyError("Classification model not loaded")

    # Future implementation will use BBMP/GHMC data (once annotated)
    raise NotImplementedError("Classification model implementation pending")


def extract_entities(text: str, language: Optional[LanguageCode] = None) -> EntityExtraction:
    """
    Extract entities (locations, stakeholders, infrastructure types, dates).

    Args:
        text: Input text to analyze
        language: Optional language hint

    Returns:
        EntityExtraction with lists of extracted entities

    Raises:
        ModelNotReadyError: If extraction model not loaded
    """
    if not ModelStatus.EXTRACTION_MODEL:
        raise ModelNotReadyError("Entity extraction model not loaded")

    # Future implementation will use Naamapadam + custom PROJECT annotation
    raise NotImplementedError("Entity extraction model implementation pending")


def analyze(text: str, language: Optional[LanguageCode] = None) -> AnalyzeResult:
    """
    Combined analysis: language detection + classification + entity extraction.

    Args:
        text: Input text to analyze
        language: Optional language hint

    Returns:
        AnalyzeResult with language, classification, and entities

    Raises:
        ModelNotReadyError: If any required model not loaded
    """
    if not all([ModelStatus.LID_MODEL, ModelStatus.CLASSIFICATION_MODEL, ModelStatus.EXTRACTION_MODEL]):
        missing = []
        if not ModelStatus.LID_MODEL:
            missing.append("language detection")
        if not ModelStatus.CLASSIFICATION_MODEL:
            missing.append("classification")
        if not ModelStatus.EXTRACTION_MODEL:
            missing.append("entity extraction")
        raise ModelNotReadyError(f"Models not loaded: {', '.join(missing)}")

    # Future implementation combines all three models
    raise NotImplementedError("Model implementations pending")
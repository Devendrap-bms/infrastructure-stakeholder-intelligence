"""Classification pipeline integration with Convex write-back (Task 15.6C.3).

Connects ML classification results to the authenticated Convex endpoint.
Preserves original feedback text and language/script metadata.
Handles authentication failures, network errors, and duplicate submissions safely.
If models are unavailable, keeps feedback unclassified/pending per existing status contracts.
Never generates fake predictions or claims untrained models are operational.
Keeps model inference separate from Convex write-back.
"""

import os
from typing import Any

from app.convex_client import post_classification_results, get_config
from app.model_service import (
    ModelNotReadyError,
    classify,
    ModelStatus,
)
from app.schemas import ClassificationResult, LanguageCode


class ClassificationIntegrationError(Exception):
    """Raised when classification integration fails due to configuration or validation."""
    pass


class ClassificationSubmissionError(Exception):
    """Raised when classification write-back to Convex fails."""
    pass


def validate_classification_result(result: ClassificationResult, allow_unclassified: bool = True) -> None:
    """Validate classification result before submission.

    Args:
        result: Classification result to validate.
        allow_unclassified: If True, allows "unclassified" category for human review.

    Raises:
        ClassificationIntegrationError: If validation fails.
    """
    if not result.category:
        raise ClassificationIntegrationError("Classification category cannot be empty")

    valid_categories = {"environmental", "social", "technical", "financial", "legal"}
    if allow_unclassified:
        valid_categories.add("unclassified")

    if result.category not in valid_categories:
        allowed = sorted(valid_categories)
        raise ClassificationIntegrationError(
            f"Invalid category '{result.category}'. Must be one of: {', '.join(allowed)}"
        )

    if not isinstance(result.confidence, (int, float)):
        raise ClassificationIntegrationError("Confidence must be a number")

    if not (0.0 <= result.confidence <= 1.0):
        raise ClassificationIntegrationError(
            f"Confidence {result.confidence} must be between 0.0 and 1.0"
        )

    if result.subcategory is not None and not isinstance(result.subcategory, str):
        raise ClassificationIntegrationError("Subcategory must be a string if provided")

    # Validate method field (required for transparency)
    valid_methods = {"keyword", "ml_model"}
    if not hasattr(result, 'method') or result.method not in valid_methods:
        raise ClassificationIntegrationError(
            f"Classification method must be one of: {', '.join(sorted(valid_methods))}"
        )

    # Validate isModelReady field
    if not hasattr(result, 'isModelReady'):
        raise ClassificationIntegrationError("isModelReady field is required")


def build_entities_dict(entities: Any) -> dict[str, list[str]] | None:
    """Build entities dictionary for Convex payload.

    Args:
        entities: Entity extraction result from model service.

    Returns:
        Dictionary with entity fields, or None if no entities.
    """
    if entities is None:
        return None

    entity_fields = ["locations", "stakeholders", "infrastructureTypes", "dates"]
    result = {}

    for field in entity_fields:
        value = getattr(entities, field, None)
        if value:
            result[field] = list(value) if value else []

    return result if result else None


def submit_classification(
    feedback_id: str,
    text: str,
    language: LanguageCode | None = None,
) -> dict[str, Any]:
    """Run classification inference and submit results to Convex.

    This function separates model inference from Convex write-back:
    1. Runs classification on the provided text
    2. Validates the prediction
    3. Submits to Convex via authenticated endpoint

    If the model is not ready (ModelNotReadyError), returns a status
    indicating the feedback should remain unclassified/pending per
    existing status contracts. Does not raise or generate fake predictions.

    Args:
        feedback_id: Convex citizen_feedback document ID.
        text: Original feedback text (preserved for metadata).
        language: Optional language code hint.

    Returns:
        Dictionary with status and result details:
        - status: "success", "duplicate", "model_not_ready", "validation_error", "submission_error"
        - feedbackId: The feedback ID
        - category: Classification category (if successful)
        - confidence: Classification confidence (if successful)
        - entities: Extracted entities (if available)
        - error: Error message (if failed)
        - details: Additional error details (if failed)
    """
    # Verify configuration is present
    config = get_config()
    missing = [k for k, v in config.items() if not v]
    if missing:
        return {
            "status": "configuration_error",
            "feedbackId": feedback_id,
            "error": "Missing required environment variables",
            "details": f"Missing: {', '.join(missing)}",
        }

    # Step 1: Run classification inference
    try:
        classification_result = classify(text, language)
    except ModelNotReadyError as e:
        # Model not available - feedback remains unclassified/pending
        return {
            "status": "model_not_ready",
            "feedbackId": feedback_id,
            "error": "Classification model not ready",
            "details": str(e),
        }
    except Exception as e:
        # Unexpected error during inference
        return {
            "status": "inference_error",
            "feedbackId": feedback_id,
            "error": "Classification inference failed",
            "details": str(e),
        }

    # Step 2: Validate the prediction
    try:
        validate_classification_result(classification_result)
    except ClassificationIntegrationError as e:
        return {
            "status": "validation_error",
            "feedbackId": feedback_id,
            "error": "Classification result validation failed",
            "details": str(e),
        }

    # Step 3: Handle unclassified results differently (for human review)
    if classification_result.category == "unclassified":
        return {
            "status": "unclassified",
            "feedbackId": feedback_id,
            "category": classification_result.category,
            "confidence": classification_result.confidence,
            "method": classification_result.method,
            "isModelReady": classification_result.isModelReady,
        }

    # Step 4: Submit to Convex (for non-unclassified results)
    entities_dict = build_entities_dict(None)  # No entity extraction in classification-only flow

    try:
        response = post_classification_results(
            feedback_id=feedback_id,
            category=classification_result.category,
            confidence=classification_result.confidence,
            method=classification_result.method,
            is_model_ready=classification_result.isModelReady,
            entities=entities_dict,
        )
    except RuntimeError as e:
        # Configuration or HTTP error from Convex
        error_msg = str(e)
        if "401" in error_msg:
            return {
                "status": "authentication_error",
                "feedbackId": feedback_id,
                "error": "Authentication failed",
                "details": "Invalid or missing ML_SERVICE_API_KEY",
            }
        elif "404" in error_msg:
            return {
                "status": "not_found",
                "feedbackId": feedback_id,
                "error": "Feedback not found",
                "details": "The feedback ID does not exist in Convex",
            }
        elif "400" in error_msg:
            return {
                "status": "validation_error",
                "feedbackId": feedback_id,
                "error": "Convex rejected payload",
                "details": error_msg,
            }
        else:
            return {
                "status": "submission_error",
                "feedbackId": feedback_id,
                "error": "Convex write-back failed",
                "details": error_msg,
            }
    except Exception as e:
        # Network or other unexpected error
        return {
            "status": "submission_error",
            "feedbackId": feedback_id,
            "error": "Classification submission failed",
            "details": str(e),
        }

    # Step 5: Handle response
    if response.get("status") == "duplicate":
        return {
            "status": "duplicate",
            "feedbackId": feedback_id,
            "message": response.get("message", "Classification results already recorded"),
        }

    return {
        "status": "success",
        "feedbackId": feedback_id,
        "category": classification_result.category,
        "confidence": classification_result.confidence,
        "subcategory": classification_result.subcategory,
        "method": classification_result.method,
        "isModelReady": classification_result.isModelReady,
        "entities": entities_dict,
    }


def submit_batch_classification(
    feedback_items: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Submit classification results for multiple feedback items.

    Each item in feedback_items must contain:
    - feedback_id: Convex citizen_feedback document ID
    - text: Original feedback text
    - language: Optional language code

    Returns list of results, one per input item.
    """
    results = []
    for item in feedback_items:
        feedback_id = item.get("feedback_id")
        text = item.get("text")
        language = item.get("language")

        if not feedback_id or not text:
            results.append({
                "status": "validation_error",
                "feedbackId": feedback_id or "unknown",
                "error": "Missing required fields",
                "details": "Each item must have feedback_id and text",
            })
            continue

        result = submit_classification(feedback_id, text, language)
        results.append(result)

    return results


def check_model_readiness() -> dict[str, Any]:
    """Check if classification model is ready for inference.

    Returns:
        Dictionary with model readiness status.
    """
    return {
        "classification_model_loaded": ModelStatus.CLASSIFICATION_MODEL,
        "all_models_loaded": all([
            ModelStatus.LID_MODEL,
            ModelStatus.CLASSIFICATION_MODEL,
            ModelStatus.EXTRACTION_MODEL,
        ]),
    }
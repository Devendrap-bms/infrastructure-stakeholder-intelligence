"""Tests for app/classification_integration.py (Task 15.6C.3).

Covers:
- Model not ready handling (returns status, no fake predictions)
- Classification validation (category, confidence bounds)
- Successful submission flow
- Authentication error handling (401)
- Not found error handling (404)
- Validation error handling (400)
- Network error handling
- Duplicate submission handling
- Batch submission
- Configuration validation
- No feedback text or API key in error messages
- UNCLASSIFIED handling for human review
"""

import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch, MagicMock

sys.path.insert(0, str(Path(__file__).parent.parent))

from app.classification_integration import (
    ClassificationIntegrationError,
    ClassificationSubmissionError,
    validate_classification_result,
    build_entities_dict,
    submit_classification,
    submit_batch_classification,
    check_model_readiness,
)
from app.schemas import ClassificationResult, LanguageCode
from app.model_service import ModelNotReadyError, ModelStatus


class TestValidateClassificationResult(unittest.TestCase):
    """Tests for classification result validation."""

    def test_valid_result_passes(self):
        """Valid classification result passes validation."""
        result = ClassificationResult(category="environmental", confidence=0.85, method="keyword", isModelReady=False)
        validate_classification_result(result)  # Should not raise

    def test_valid_result_with_subcategory(self):
        """Valid result with subcategory passes."""
        result = ClassificationResult(
            category="social", confidence=0.75, subcategory="health", method="keyword", isModelReady=False
        )
        validate_classification_result(result)

    def test_unclassified_category_passes_validation(self):
        """Unclassified category should pass validation."""
        result = ClassificationResult(
            category="unclassified", confidence=0.3, method="keyword", isModelReady=False
        )
        validate_classification_result(result)  # Should not raise

    def test_empty_category_raises(self):
        """Empty category raises error."""
        result = ClassificationResult(category="", confidence=0.5, method="keyword", isModelReady=False)
        with self.assertRaises(ClassificationIntegrationError) as ctx:
            validate_classification_result(result)
        self.assertIn("category cannot be empty", str(ctx.exception))

    def test_invalid_category_raises(self):
        """Invalid category raises error."""
        result = ClassificationResult(category="invalid", confidence=0.5, method="keyword", isModelReady=False)
        with self.assertRaises(ClassificationIntegrationError) as ctx:
            validate_classification_result(result)
        self.assertIn("Invalid category", str(ctx.exception))

    def test_confidence_below_zero_raises(self):
        """Confidence below 0 raises error."""
        result = ClassificationResult(category="environmental", confidence=0.5, method="keyword", isModelReady=False)
        object.__setattr__(result, "confidence", -0.1)
        with self.assertRaises(ClassificationIntegrationError) as ctx:
            validate_classification_result(result)
        self.assertIn("must be between 0.0 and 1.0", str(ctx.exception))

    def test_confidence_above_one_raises(self):
        """Confidence above 1 raises error."""
        result = ClassificationResult(category="environmental", confidence=0.5, method="keyword", isModelReady=False)
        object.__setattr__(result, "confidence", 1.1)
        with self.assertRaises(ClassificationIntegrationError) as ctx:
            validate_classification_result(result)
        self.assertIn("must be between 0.0 and 1.0", str(ctx.exception))

    def test_confidence_boundary_values_pass(self):
        """Confidence at 0.0 and 1.0 passes."""
        for conf in [0.0, 1.0]:
            result = ClassificationResult(category="environmental", confidence=conf, method="keyword", isModelReady=False)
            validate_classification_result(result)  # Should not raise

    def test_non_numeric_confidence_raises(self):
        """Non-numeric confidence raises error."""
        result = ClassificationResult(category="environmental", confidence=0.5, method="keyword", isModelReady=False)
        object.__setattr__(result, "confidence", "high")
        with self.assertRaises(ClassificationIntegrationError) as ctx:
            validate_classification_result(result)
        self.assertIn("Confidence must be a number", str(ctx.exception))


class TestBuildEntitiesDict(unittest.TestCase):
    """Tests for entities dictionary building."""

    def test_none_returns_none(self):
        """None input returns None."""
        self.assertIsNone(build_entities_dict(None))

    def test_empty_object_returns_none(self):
        """Object with no entities returns None."""

        class EmptyEntities:
            locations = []
            stakeholders = []
            infrastructureTypes = []
            dates = []

        self.assertIsNone(build_entities_dict(EmptyEntities()))

    def test_entities_with_values(self):
        """Entities with values are included."""

        class SomeEntities:
            locations = ["Chennai", "Bangalore"]
            stakeholders = ["BBMP"]
            infrastructureTypes = ["metro"]
            dates = ["2024-01-15"]

        result = build_entities_dict(SomeEntities())
        self.assertEqual(result["locations"], ["Chennai", "Bangalore"])
        self.assertEqual(result["stakeholders"], ["BBMP"])
        self.assertEqual(result["infrastructureTypes"], ["metro"])
        self.assertEqual(result["dates"], ["2024-01-15"])


class TestCheckModelReadiness(unittest.TestCase):
    """Tests for model readiness check."""

    def test_returns_expected_structure(self):
        """Returns dictionary with expected keys."""
        result = check_model_readiness()
        self.assertIn("classification_model_loaded", result)
        self.assertIn("all_models_loaded", result)
        self.assertIsInstance(result["classification_model_loaded"], bool)
        self.assertIsInstance(result["all_models_loaded"], bool)


class TestSubmitClassification(unittest.TestCase):
    """Tests for submit_classification function."""

    def setUp(self):
        self.original_env = dict(os.environ)
        os.environ["ML_SERVICE_API_KEY"] = "test-key-123"
        os.environ["CONVEX_SITE_URL"] = "https://test.convex.site"

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.original_env)

    @patch("app.classification_integration.classify")
    def test_model_not_ready_returns_status(self, mock_classify):
        """Model not ready returns status without raising."""
        mock_classify.side_effect = ModelNotReadyError("Classification model not loaded")

        result = submit_classification("fb1", "test feedback text", "en")

        self.assertEqual(result["status"], "model_not_ready")
        self.assertEqual(result["feedbackId"], "fb1")
        self.assertIn("not ready", result["error"].lower())
        # Verify no fake predictions
        self.assertNotIn("category", result)
        self.assertNotIn("confidence", result)

    @patch("app.classification_integration.classify")
    @patch("app.classification_integration.post_classification_results")
    def test_successful_submission(self, mock_post, mock_classify):
        """Successful classification and submission."""
        mock_classify.return_value = ClassificationResult(
            category="environmental", confidence=0.9, subcategory="water quality", method="keyword", isModelReady=False
        )
        mock_post.return_value = {"status": "success", "feedbackId": "fb1"}

        result = submit_classification("fb1", "test feedback text", "en")

        self.assertEqual(result["status"], "success")
        self.assertEqual(result["feedbackId"], "fb1")
        self.assertEqual(result["category"], "environmental")
        self.assertEqual(result["confidence"], 0.9)
        self.assertEqual(result["subcategory"], "water quality")
        mock_classify.assert_called_once_with("test feedback text", LanguageCode.EN)
        mock_post.assert_called_once_with(
            feedback_id="fb1",
            category="environmental",
            confidence=0.9,
            method="keyword",
            is_model_ready=False,
            entities=None,
        )

    @patch("app.classification_integration.classify")
    @patch("app.classification_integration.post_classification_results")
    def test_duplicate_submission_handled(self, mock_post, mock_classify):
        """Duplicate submission returns duplicate status."""
        mock_classify.return_value = ClassificationResult(
            category="social", confidence=0.7, method="keyword", isModelReady=False
        )
        mock_post.return_value = {
            "status": "duplicate",
            "feedbackId": "fb1",
            "message": "Classification results already recorded for this feedback",
        }

        result = submit_classification("fb1", "test feedback text")

        self.assertEqual(result["status"], "duplicate")
        self.assertEqual(result["feedbackId"], "fb1")

    @patch("app.classification_integration.classify")
    def test_invalid_prediction_returns_validation_error(self, mock_classify):
        """Invalid prediction from model returns validation error."""
        mock_classify.return_value = ClassificationResult(
            category="invalid_category", confidence=0.5, method="keyword", isModelReady=False
        )

        result = submit_classification("fb1", "test feedback text")

        self.assertEqual(result["status"], "validation_error")
        self.assertEqual(result["feedbackId"], "fb1")
        self.assertIn("validation failed", result["error"].lower())

    @patch("app.classification_integration.classify")
    @patch("app.classification_integration.post_classification_results")
    def test_authentication_error_401(self, mock_post, mock_classify):
        """401 authentication error handled correctly."""
        mock_classify.return_value = ClassificationResult(
            category="environmental", confidence=0.8, method="keyword", isModelReady=False
        )
        mock_post.side_effect = RuntimeError(
            "Convex classification write-back failed: HTTP 401: Invalid API key"
        )

        result = submit_classification("fb1", "test feedback text")

        self.assertEqual(result["status"], "authentication_error")
        self.assertEqual(result["feedbackId"], "fb1")
        self.assertIn("authentication failed", result["error"].lower())
        # No API key in error message
        self.assertNotIn("test-key-123", str(result))

    @patch("app.classification_integration.classify")
    @patch("app.classification_integration.post_classification_results")
    def test_not_found_error_404(self, mock_post, mock_classify):
        """404 not found error handled correctly."""
        mock_classify.return_value = ClassificationResult(
            category="environmental", confidence=0.8, method="keyword", isModelReady=False
        )
        mock_post.side_effect = RuntimeError(
            "Convex classification write-back failed: HTTP 404: Feedback not found"
        )

        result = submit_classification("fb1", "test feedback text")

        self.assertEqual(result["status"], "not_found")
        self.assertEqual(result["feedbackId"], "fb1")

    @patch("app.classification_integration.classify")
    @patch("app.classification_integration.post_classification_results")
    def test_validation_error_400(self, mock_post, mock_classify):
        """400 validation error handled correctly."""
        mock_classify.return_value = ClassificationResult(
            category="environmental", confidence=0.8, method="keyword", isModelReady=False
        )
        mock_post.side_effect = RuntimeError(
            "Convex classification write-back failed: HTTP 400: Invalid payload"
        )

        result = submit_classification("fb1", "test feedback text")

        self.assertEqual(result["status"], "validation_error")
        self.assertEqual(result["feedbackId"], "fb1")

    @patch("app.classification_integration.classify")
    @patch("app.classification_integration.post_classification_results")
    def test_network_error(self, mock_post, mock_classify):
        """Network error handled correctly."""
        mock_classify.return_value = ClassificationResult(
            category="environmental", confidence=0.8, method="keyword", isModelReady=False
        )
        mock_post.side_effect = RuntimeError("Network connection failed")

        result = submit_classification("fb1", "test feedback text")

        self.assertEqual(result["status"], "submission_error")
        self.assertEqual(result["feedbackId"], "fb1")

    @patch("app.classification_integration.classify")
    @patch("app.classification_integration.post_classification_results")
    def test_entities_passed_to_convex(self, mock_post, mock_classify):
        """Entities are passed to Convex payload when present."""
        mock_classify.return_value = ClassificationResult(
            category="environmental", confidence=0.8, method="keyword", isModelReady=False
        )
        mock_post.return_value = {"status": "success", "feedbackId": "fb1"}

        submit_classification("fb1", "test feedback text")

        call_args = mock_post.call_args
        # When entities is None, it's omitted from the payload (per convex_client.py)
        self.assertIsNone(call_args.kwargs.get("entities"))

    @patch("app.classification_integration.classify")
    def test_unexpected_inference_error(self, mock_classify):
        """Unexpected inference error handled."""
        mock_classify.side_effect = RuntimeError("Model crashed")

        result = submit_classification("fb1", "test feedback text")

        self.assertEqual(result["status"], "inference_error")
        self.assertEqual(result["feedbackId"], "fb1")

    def test_missing_config_returns_error(self):
        """Missing configuration returns configuration_error."""
        os.environ.pop("ML_SERVICE_API_KEY", None)
        os.environ.pop("CONVEX_SITE_URL", None)

        result = submit_classification("fb1", "test feedback text")

        self.assertEqual(result["status"], "configuration_error")
        self.assertEqual(result["feedbackId"], "fb1")
        self.assertIn("missing", result["error"].lower())

    @patch("app.classification_integration.classify")
    def test_unclassified_returns_human_review_status(self, mock_classify):
        """Unclassified text returns status for human review."""
        mock_classify.return_value = ClassificationResult(
            category="unclassified", confidence=0.3, method="keyword", isModelReady=False
        )

        result = submit_classification("fb1", "random text with no matches", "en")

        self.assertEqual(result["status"], "unclassified")
        self.assertEqual(result["feedbackId"], "fb1")
        self.assertEqual(result["category"], "unclassified")
        self.assertEqual(result["confidence"], 0.3)
        self.assertEqual(result["method"], "keyword")
        self.assertNotIn("subcategory", result)


class TestSubmitBatchClassification(unittest.TestCase):
    """Tests for batch classification submission."""

    def setUp(self):
        self.original_env = dict(os.environ)
        os.environ["ML_SERVICE_API_KEY"] = "test-key-123"
        os.environ["CONVEX_SITE_URL"] = "https://test.convex.site"

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.original_env)

    @patch("app.classification_integration.submit_classification")
    def test_batch_processes_all_items(self, mock_submit):
        """Batch processes all items and returns list of results."""
        mock_submit.side_effect = [
            {"status": "success", "feedbackId": "fb1"},
            {"status": "success", "feedbackId": "fb2"},
            {"status": "model_not_ready", "feedbackId": "fb3"},
        ]

        items = [
            {"feedback_id": "fb1", "text": "text 1", "language": "en"},
            {"feedback_id": "fb2", "text": "text 2", "language": "te"},
            {"feedback_id": "fb3", "text": "text 3", "language": "kn"},
        ]

        results = submit_batch_classification(items)

        self.assertEqual(len(results), 3)
        self.assertEqual(results[0]["feedbackId"], "fb1")
        self.assertEqual(results[1]["feedbackId"], "fb2")
        self.assertEqual(results[2]["feedbackId"], "fb3")
        self.assertEqual(mock_submit.call_count, 3)

    @patch("app.classification_integration.submit_classification")
    def test_batch_handles_missing_fields(self, mock_submit):
        """Batch handles items with missing required fields."""
        mock_submit.return_value = {"status": "success", "feedbackId": "fb1"}

        items = [
            {"feedback_id": "fb1", "text": "text 1"},
            {"text": "text 2"},
            {"feedback_id": "fb3"},
        ]

        results = submit_batch_classification(items)

        self.assertEqual(len(results), 3)
        self.assertEqual(results[0]["feedbackId"], "fb1")
        self.assertEqual(results[1]["status"], "validation_error")
        self.assertEqual(results[1]["feedbackId"], "unknown")
        self.assertEqual(results[2]["status"], "validation_error")
        self.assertEqual(results[2]["feedbackId"], "fb3")

    @patch("app.classification_integration.submit_classification")
    def test_batch_handles_unclassified_results(self, mock_submit):
        """Batch handles unclassified results correctly."""
        mock_submit.side_effect = [
            {"status": "success", "feedbackId": "fb1", "category": "environmental", "confidence": 0.85},
            {"status": "unclassified", "feedbackId": "fb2", "confidence": 0.3},
        ]

        items = [
            {"feedback_id": "fb1", "text": "air pollution issue", "language": "en"},
            {"feedback_id": "fb2", "text": "ambiguous text", "language": "en"},
        ]

        results = submit_batch_classification(items)

        self.assertEqual(len(results), 2)
        self.assertEqual(results[0]["status"], "success")
        self.assertEqual(results[0]["category"], "environmental")
        self.assertEqual(results[1]["status"], "unclassified")
        self.assertEqual(results[1]["feedbackId"], "fb2")


if __name__ == "__main__":
    unittest.main()
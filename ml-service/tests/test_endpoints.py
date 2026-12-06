"""Tests for ML Service API endpoints.

Tests:
- Health endpoint model status
- Model-not-ready responses (503)
- Request validation
- Error responses

Uses built-in unittest since pytest not in venv.
"""

import platform
import unittest

import torch
from fastapi.testclient import TestClient

from app.main import app
from app.model_service import ModelStatus


class TestHealthEndpoint(unittest.TestCase):
    """Tests for GET /health endpoint."""

    def setUp(self):
        self.client = TestClient(app)

    def test_health_returns_200(self):
        """Health endpoint returns HTTP 200."""
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)

    def test_health_structure(self):
        """Health response has expected structure."""
        response = self.client.get("/health")
        data = response.json()

        # Status is "ok" if models loaded, "degraded" if keyword fallback only
        self.assertIn(data["status"], ["ok", "degraded"])
        self.assertEqual(data["service"], "ml-service")
        self.assertIn("python", data)
        self.assertIn("torch", data)
        self.assertIn("cuda_available", data)
        self.assertIn("models_loaded", data)
        self.assertIn("models", data)
        self.assertIn("device", data)

    def test_health_has_dynamic_values(self):
        """Health endpoint returns actual runtime values (not hardcoded)."""
        response = self.client.get("/health")
        data = response.json()

        self.assertEqual(data["python"], platform.python_version())
        self.assertEqual(data["torch"], torch.__version__)
        self.assertEqual(data["cuda_available"], torch.cuda.is_available())

    def test_health_models_loaded_is_false_at_start(self):
        """Models are not loaded in Phase 0-3."""
        response = self.client.get("/health")
        data = response.json()

        self.assertFalse(data["models_loaded"])
        # models should be an empty array when not loaded (per SHARED_CONTRACTS.md §6.1)
        self.assertEqual(data["models"], [])

    def test_health_device_reported(self):
        """Health reports correct device based on CUDA availability."""
        response = self.client.get("/health")
        data = response.json()

        expected_device = "cuda:0" if torch.cuda.is_available() else "cpu"
        self.assertEqual(data["device"], expected_device)


class TestDetectLanguageEndpoint(unittest.TestCase):
    """Tests for POST /detect-language endpoint."""

    def setUp(self):
        self.client = TestClient(app)

    def test_valid_request_returns_200(self):
        """Detection returns 200 with keyword fallback when model not ready."""
        response = self.client.post(
            "/detect-language",
            json={"text": "This is a test"}
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("language", data)
        self.assertIn("confidence", data)
        self.assertIn("script", data)

    def test_empty_text_returns_422(self):
        """Empty text is rejected with 422."""
        response = self.client.post(
            "/detect-language",
            json={"text": ""}
        )
        self.assertEqual(response.status_code, 422)

    def test_missing_text_returns_422(self):
        """Missing text field returns 422."""
        response = self.client.post("/detect-language", json={})
        self.assertEqual(response.status_code, 422)

    def test_oversized_text_returns_422(self):
        """Text over 1000 characters returns 422."""
        response = self.client.post(
            "/detect-language",
            json={"text": "a" * 1001}
        )
        self.assertEqual(response.status_code, 422)


class TestClassifyEndpoint(unittest.TestCase):
    """Tests for POST /classify endpoint."""

    def setUp(self):
        self.client = TestClient(app)

    def test_valid_request_returns_200(self):
        """Classification returns 200 with keyword fallback when model not ready."""
        response = self.client.post(
            "/classify",
            json={"texts": ["air pollution"]}
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("results", data)
        self.assertEqual(len(data["results"]), 1)
        self.assertIn("category", data["results"][0])
        self.assertIn("confidence", data["results"][0])
        self.assertIn("method", data["results"][0])
        self.assertFalse(data["results"][0]["isModelReady"])  # No trained model loaded

    def test_unclassified_text_returns_unclassified(self):
        """Text with no matching keywords returns unclassified category."""
        response = self.client.post(
            "/classify",
            json={"texts": ["xyz random text no matches"]}
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["results"][0]["category"], "unclassified")
        self.assertEqual(data["results"][0]["confidence"], 0.3)

    def test_empty_texts_list_returns_validation_error(self):
        """Empty texts list should fail."""
        response = self.client.post(
            "/classify",
            json={"texts": []}
        )
        self.assertEqual(response.status_code, 422)

    def test_language_text_mismatch_returns_422(self):
        """Language/text count mismatch returns 422."""
        response = self.client.post(
            "/classify",
            json={
                "texts": ["text1", "text2"],
                "languages": ["en"]
            }
        )
        self.assertEqual(response.status_code, 422)


class TestExtractEndpoint(unittest.TestCase):
    """Tests for POST /extract endpoint."""

    def setUp(self):
        self.client = TestClient(app)

    def test_valid_request_returns_200(self):
        """Extraction returns 200 with pattern-based methods when model not ready."""
        response = self.client.post(
            "/extract",
            json={"texts": ["extract locations from this text"]}
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("results", data)
        self.assertEqual(len(data["results"]), 1)
        self.assertIn("locations", data["results"][0])
        self.assertIn("infrastructureTypes", data["results"][0])


class TestAnalyzeEndpoint(unittest.TestCase):
    """Tests for POST /analyze endpoint."""

    def setUp(self):
        self.client = TestClient(app)

    def test_valid_request_returns_200(self):
        """Analysis returns 200 with keyword fallback when model not ready."""
        response = self.client.post(
            "/analyze",
            json={"texts": ["air pollution environmental issue"]}
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("results", data)
        self.assertEqual(len(data["results"]), 1)
        result = data["results"][0]
        self.assertIn("language", result)
        self.assertIn("classification", result)
        self.assertIn("entities", result)
        self.assertFalse(result["classification"]["isModelReady"])

    def test_batch_analysis_returns_200(self):
        """Batch analysis returns 200 with keyword fallback."""
        response = self.client.post(
            "/analyze",
            json={
                "texts": ["air pollution", "road pothole issue"],
                "languages": ["en", "en"]
            }
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(len(data["results"]), 2)

    def test_validation_error_on_empty_texts(self):
        """Empty texts array returns validation error."""
        response = self.client.post(
            "/analyze",
            json={"texts": []}
        )
        self.assertEqual(response.status_code, 422)


class TestValidationRules(unittest.TestCase):
    """Tests for validation rules per requirements."""

    def setUp(self):
        self.client = TestClient(app)

    def test_max_text_length_1000(self):
        """Each text limited to 1000 characters."""
        response = self.client.post(
            "/detect-language",
            json={"text": "a" * 1000}
        )
        self.assertEqual(response.status_code, 200)  # Keyword fallback works

        response = self.client.post(
            "/detect-language",
            json={"text": "a" * 1001}
        )
        self.assertEqual(response.status_code, 422)

    def test_max_batch_size_32(self):
        """Batch endpoints limited to 32 items."""
        response = self.client.post(
            "/classify",
            json={"texts": ["a"] * 33}
        )
        self.assertEqual(response.status_code, 422)

    def test_supported_languages_accepted(self):
        """All 5 supported languages are accepted."""
        supported = ["en", "te", "te-Latn", "kn", "kn-Latn"]
        for lang in supported:
            response = self.client.post(
                "/classify",
                json={"texts": ["test environmental pollution"], "languages": [lang]}
            )
            # Should pass validation and work with keyword fallback
            self.assertEqual(response.status_code, 200, f"Language {lang} was rejected")
            data = response.json()
            self.assertIn("results", data)

    def test_empty_text_rejection(self):
        """Empty and whitespace-only text rejected."""
        for text in ["", "   ", "\n\t"]:
            response = self.client.post(
                "/detect-language",
                json={"text": text}
            )
            self.assertEqual(response.status_code, 422, f"Text '{text}' should be rejected")


if __name__ == "__main__":
    unittest.main()
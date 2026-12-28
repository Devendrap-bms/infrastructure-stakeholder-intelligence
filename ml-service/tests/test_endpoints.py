"""Tests for ML Service API endpoints.

Tests:
- Health endpoint model status
- Model-not-ready responses (503)
- Request validation
- Error responses

Uses built-in unittest since pytest not in venv.
"""

import platform
import os
import unittest
from unittest.mock import patch

import torch
from fastapi.testclient import TestClient

from app.main import app
from app.model_service import ModelNotReadyError, ModelStatus

TEST_ML_SERVICE_API_KEY = "test-ml-service-api-key"


class AuthenticatedEndpointTestCase(unittest.TestCase):
    """Base test case for protected ML inference endpoints."""

    def setUp(self):
        self.original_api_key = os.environ.get("ML_SERVICE_API_KEY")
        os.environ["ML_SERVICE_API_KEY"] = TEST_ML_SERVICE_API_KEY
        self.client = TestClient(
            app,
            headers={"Authorization": f"Bearer {TEST_ML_SERVICE_API_KEY}"},
        )

    def tearDown(self):
        if self.original_api_key is None:
            os.environ.pop("ML_SERVICE_API_KEY", None)
        else:
            os.environ["ML_SERVICE_API_KEY"] = self.original_api_key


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

    def test_health_models_loaded_reflects_actual_weights(self):
        """Health reports models_loaded accurately matching ModelStatus."""
        response = self.client.get("/health")
        data = response.json()

        self.assertEqual(data["models_loaded"], ModelStatus.CLASSIFICATION_MODEL)
        if ModelStatus.CLASSIFICATION_MODEL:
            self.assertGreaterEqual(len(data["models"]), 1)
        else:
            self.assertEqual(data["models"], [])

    def test_health_device_reported(self):
        """Health reports correct device based on CUDA availability."""
        response = self.client.get("/health")
        data = response.json()

        expected_device = "cuda:0" if torch.cuda.is_available() else "cpu"
        self.assertEqual(data["device"], expected_device)


class TestDetectLanguageEndpoint(AuthenticatedEndpointTestCase):
    """Tests for POST /detect-language endpoint."""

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


class TestClassifyEndpoint(AuthenticatedEndpointTestCase):
    """Tests for POST /classify endpoint."""

    def test_valid_request_returns_200(self):
        """Classification returns 200 and accurate method/isModelReady matching ModelStatus."""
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
        self.assertEqual(data["results"][0]["isModelReady"], ModelStatus.CLASSIFICATION_MODEL)
        self.assertEqual(
            data["results"][0]["method"],
            "ml_model" if ModelStatus.CLASSIFICATION_MODEL else "keyword",
        )

    def test_unclassified_text_returns_unclassified_in_keyword_fallback(self):
        """Text with no matching keywords returns unclassified category when in keyword fallback."""
        with patch.object(ModelStatus, "CLASSIFICATION_MODEL", False):
            response = self.client.post(
                "/classify",
                json={"texts": ["xyz random text no matches"]}
            )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["results"][0]["category"], "unclassified")
        self.assertEqual(data["results"][0]["confidence"], 0.3)
        self.assertFalse(data["results"][0]["isModelReady"])
        self.assertEqual(data["results"][0]["method"], "keyword")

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

    def test_inference_failure_returns_503_instead_of_fake_unclassified_result(self):
        with patch(
            "app.routes.classify",
            side_effect=ModelNotReadyError("Inference resources unavailable"),
        ):
            response = self.client.post(
                "/classify",
                json={"texts": ["water quality concern"]},
            )

        self.assertEqual(response.status_code, 503)
        self.assertIn("Inference resources unavailable", response.json()["detail"])


class TestExtractEndpoint(AuthenticatedEndpointTestCase):
    """Tests for POST /extract endpoint."""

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


class TestAnalyzeEndpoint(AuthenticatedEndpointTestCase):
    """Tests for POST /analyze endpoint."""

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
        self.assertEqual(result["classification"]["isModelReady"], ModelStatus.CLASSIFICATION_MODEL)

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


class TestValidationRules(AuthenticatedEndpointTestCase):
    """Tests for validation rules per requirements."""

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


class TestProtectedEndpointAuthentication(unittest.TestCase):
    """Tests for service authentication on inference routes."""

    def setUp(self):
        self.client = TestClient(app)

    def test_inference_endpoints_reject_missing_and_invalid_credentials(self):
        with patch.dict(os.environ, {"ML_SERVICE_API_KEY": TEST_ML_SERVICE_API_KEY}):
            for path, body in (
                ("/classify", {"texts": ["road damage"]}),
                ("/extract", {"texts": ["road near village"]}),
                ("/analyze", {"texts": ["road damage"]}),
            ):
                missing = self.client.post(path, json=body)
                invalid = self.client.post(
                    path,
                    json=body,
                    headers={"Authorization": "Bearer wrong-key"},
                )
                self.assertEqual(missing.status_code, 401, path)
                self.assertEqual(invalid.status_code, 401, path)

    def test_inference_endpoints_fail_closed_when_key_is_unconfigured(self):
        with patch.dict(os.environ, {"ML_SERVICE_API_KEY": ""}):
            response = self.client.post(
                "/classify",
                json={"texts": ["road damage"]},
                headers={"Authorization": f"Bearer {TEST_ML_SERVICE_API_KEY}"},
            )

        self.assertEqual(response.status_code, 503)


class TestExtractTextEndpoint(AuthenticatedEndpointTestCase):
    """Tests for POST /extract-text endpoint."""

    def test_valid_txt_extraction(self):
        import base64
        content = base64.b64encode(
            b"Detailed Project Report for Bengaluru Metro Phase 3. Water supply and drainage assessment."
        ).decode("ascii")
        response = self.client.post(
            "/extract-text",
            json={
                "file_content": content,
                "file_type": "text/plain",
                "file_info": "dpr_summary.txt",
            },
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("Bengaluru Metro Phase 3", data["text"])
        self.assertEqual(data["extraction_method"], "txt_parse")
        self.assertGreaterEqual(len(data["chunks"]), 1)

    def test_invalid_base64_rejected(self):
        response = self.client.post(
            "/extract-text",
            json={
                "file_content": "!!!not-valid-base64!!!",
                "file_type": "text/plain",
                "file_info": "bad.txt",
            },
        )
        self.assertEqual(response.status_code, 400)

    def test_unsupported_file_type_rejected(self):
        import base64
        content = base64.b64encode(b"hello").decode("ascii")
        response = self.client.post(
            "/extract-text",
            json={
                "file_content": content,
                "file_type": "application/octet-stream",
                "file_info": "bad.bin",
            },
        )
        self.assertEqual(response.status_code, 400)

    def test_extract_text_requires_auth(self):
        import base64
        unauth_client = TestClient(app)
        content = base64.b64encode(b"hello").decode("ascii")
        response = unauth_client.post(
            "/extract-text",
            json={"file_content": content, "file_type": "text/plain"},
        )
        self.assertEqual(response.status_code, 401)


class TestSimilarityAndDocumentIntelligenceEndpoints(AuthenticatedEndpointTestCase):
    """Tests for POST /similarity and POST /document-intelligence."""

    def test_similarity_detects_matching_concern(self):
        response = self.client.post(
            "/similarity",
            json={
                "query_text": "Sewer backup and drainage overflow in Ward 12",
                "candidates": [
                    "Sewer backup and drainage overflow near Ward 12",
                    "New library opening schedule announced",
                ],
                "duplicate_threshold": 0.7,
            },
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["hasDuplicate"])
        self.assertEqual(data["matches"][0]["index"], 0)
        self.assertGreaterEqual(data["matches"][0]["score"], 0.7)

    def test_document_intelligence_extracts_structured_facts(self):
        response = self.client.post(
            "/document-intelligence",
            json={
                "chunks": [
                    "Detailed Project Report for Bengaluru Metro Phase 3. Estimated cost is INR 450 crore with completion in 24 months. MoEFCC environmental clearance is required. Risk of monsoon waterlogging in Ward 12 requires drainage upgrade mitigation."
                ],
                "document_type": "DPR",
            },
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["verificationStatus"], "unverified")
        self.assertGreaterEqual(len(data["budgetMentions"]), 1)
        self.assertGreaterEqual(len(data["timelineMentions"]), 1)
        self.assertGreaterEqual(len(data["regulatoryRequirements"]), 1)
        self.assertGreaterEqual(len(data["documentedRisks"]), 1)
        self.assertGreaterEqual(len(data["mitigationMeasures"]), 1)


if __name__ == "__main__":
    unittest.main()
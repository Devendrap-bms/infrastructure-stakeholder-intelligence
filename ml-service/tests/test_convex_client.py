"""Tests for app/convex_client.py (Task 15.6C.2).

Covers:
- Environment variable validation (missing ML_SERVICE_API_KEY / CONVEX_SITE_URL)
- Successful write-back request construction (URL, headers, payload)
- Duplicate-response handling
- HTTP error handling (401, 404, 500)
- No API key or feedback text in raised error messages
"""

import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch, MagicMock

sys.path.insert(0, str(Path(__file__).parent.parent))

from app import convex_client


class TestEnvironmentValidation(unittest.TestCase):
    """Tests for required environment variables."""

    def setUp(self):
        self.original_env = dict(os.environ)

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.original_env)

    def _set_valid_env(self):
        os.environ["ML_SERVICE_API_KEY"] = "test-key-123"
        os.environ["CONVEX_SITE_URL"] = "https://test.convex.site"

    def test_missing_api_key_raises(self):
        os.environ["CONVEX_SITE_URL"] = "https://test.convex.site"
        os.environ.pop("ML_SERVICE_API_KEY", None)
        with self.assertRaises(RuntimeError) as ctx:
            convex_client.post_classification_results("fb1", "social", 0.5, "keyword", False)
        self.assertIn("ML_SERVICE_API_KEY", str(ctx.exception))

    def test_missing_site_url_raises(self):
        os.environ["ML_SERVICE_API_KEY"] = "test-key-123"
        os.environ.pop("CONVEX_SITE_URL", None)
        with self.assertRaises(RuntimeError) as ctx:
            convex_client.post_classification_results("fb1", "social", 0.5, "keyword", False)
        self.assertIn("CONVEX_SITE_URL", str(ctx.exception))


class TestRequestConstruction(unittest.TestCase):
    """Tests for URL, headers and payload of the write-back request."""

    def setUp(self):
        self.original_env = dict(os.environ)
        os.environ["ML_SERVICE_API_KEY"] = "test-key-123"
        os.environ["CONVEX_SITE_URL"] = "https://test.convex.site"

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.original_env)

    @patch("app.convex_client.httpx.Client")
    def test_successful_call_posts_to_correct_url(self, mock_client_cls):
        mock_response = MagicMock(status_code=200)
        mock_response.json.return_value = {"status": "success", "feedbackId": "fb1"}
        mock_client = MagicMock()
        mock_client.post.return_value = mock_response
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        mock_client_cls.return_value = mock_client

        result = convex_client.post_classification_results(
            "fb1",
            "environmental",
            0.85,
            "keyword",
            False,
            {"locations": ["Chennai"]},
        )

        self.assertEqual(result["status"], "success")
        call_args = mock_client.post.call_args
        self.assertEqual(
            call_args.args[0],
            "https://test.convex.site/ml_service/classification-results",
        )
        self.assertEqual(
            call_args.kwargs["headers"],
            {"Authorization": "Bearer test-key-123"},
        )
        self.assertEqual(
            call_args.kwargs["json"],
            {
                "feedbackId": "fb1",
                "category": "environmental",
                "confidence": 0.85,
                "method": "keyword",
                "isModelReady": False,
                "entities": {"locations": ["Chennai"]},
            },
        )

    @patch("app.convex_client.httpx.Client")
    def test_entities_omitted_when_none(self, mock_client_cls):
        mock_response = MagicMock(status_code=200)
        mock_response.json.return_value = {"status": "success"}
        mock_client = MagicMock()
        mock_client.post.return_value = mock_response
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        mock_client_cls.return_value = mock_client

        convex_client.post_classification_results("fb1", "social", 0.5, "keyword", False)

        payload = mock_client.post.call_args.kwargs["json"]
        self.assertNotIn("entities", payload)

    @patch("app.convex_client.httpx.Client")
    def test_trailing_slash_in_site_url_is_handled(self, mock_client_cls):
        os.environ["CONVEX_SITE_URL"] = "https://test.convex.site/"
        mock_response = MagicMock(status_code=200)
        mock_response.json.return_value = {"status": "success"}
        mock_client = MagicMock()
        mock_client.post.return_value = mock_response
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        mock_client_cls.return_value = mock_client

        convex_client.post_classification_results("fb1", "social", 0.5, "keyword", False)

        url = mock_client.post.call_args.args[0]
        self.assertFalse(url.endswith("//"))


class TestErrorResponseHandling(unittest.TestCase):
    """Tests for non-2xx responses from Convex."""

    def setUp(self):
        self.original_env = dict(os.environ)
        os.environ["ML_SERVICE_API_KEY"] = "test-key-123"
        os.environ["CONVEX_SITE_URL"] = "https://test.convex.site"

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.original_env)

    def _make_client(self, status_code: int, body: str):
        mock_response = MagicMock(status_code=status_code, text=body)
        mock_client = MagicMock()
        mock_client.post.return_value = mock_response
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        return mock_client

    @patch("app.convex_client.httpx.Client")
    def test_401_invalid_key_raises_runtime_error(self, mock_client_cls):
        mock_client_cls.return_value = self._make_client(401, '{"error": "Invalid API key"}')
        with self.assertRaises(RuntimeError) as ctx:
            convex_client.post_classification_results("fb1", "social", 0.5, "keyword", False)
        self.assertIn("401", str(ctx.exception))

    @patch("app.convex_client.httpx.Client")
    def test_404_unknown_feedback_raises_runtime_error(self, mock_client_cls):
        mock_client_cls.return_value = self._make_client(404, '{"error": "Feedback not found"}')
        with self.assertRaises(RuntimeError):
            convex_client.post_classification_results("fb1", "social", 0.5, "keyword", False)

    @patch("app.convex_client.httpx.Client")
    def test_error_message_does_not_contain_api_key(self, mock_client_cls):
        mock_client_cls.return_value = self._make_client(500, '{"error": "boom"}')
        with self.assertRaises(RuntimeError) as ctx:
            convex_client.post_classification_results("fb1", "social", 0.5, "keyword", False)
        self.assertNotIn("test-key-123", str(ctx.exception))

    @patch("app.convex_client.httpx.Client")
    def test_duplicate_response_returns_parsed_body(self, mock_client_cls):
        mock_response = MagicMock(status_code=200)
        mock_response.json.return_value = {
            "status": "duplicate",
            "feedbackId": "fb1",
        }
        mock_client = MagicMock()
        mock_client.post.return_value = mock_response
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        mock_client_cls.return_value = mock_client

        result = convex_client.post_classification_results("fb1", "social", 0.5, "keyword", False)
        self.assertEqual(result["status"], "duplicate")

    @patch("app.convex_client.time.sleep")
    @patch("app.convex_client.httpx.Client")
    def test_retries_transient_server_errors_with_same_idempotency_key(self, mock_client_cls, _mock_sleep):
        transient = MagicMock(status_code=503)
        success = MagicMock(status_code=200)
        success.json.return_value = {"status": "success", "feedbackId": "fb1"}
        mock_client = MagicMock()
        mock_client.post.side_effect = [transient, success]
        mock_client.__enter__ = MagicMock(return_value=mock_client)
        mock_client.__exit__ = MagicMock(return_value=False)
        mock_client_cls.return_value = mock_client

        result = convex_client.post_classification_results(
            "fb1", "social", 0.5, "keyword", False
        )

        self.assertEqual(result["status"], "success")
        self.assertEqual(mock_client.post.call_count, 2)
        self.assertEqual(
            mock_client.post.call_args_list[0].kwargs["json"],
            mock_client.post.call_args_list[1].kwargs["json"],
        )

    @patch("app.convex_client.time.sleep")
    @patch("app.convex_client.httpx.Client")
    def test_does_not_retry_client_errors(self, mock_client_cls, mock_sleep):
        mock_client_cls.return_value = self._make_client(401, '{"error": "Invalid API key"}')

        with self.assertRaisesRegex(RuntimeError, "HTTP 401"):
            convex_client.post_classification_results(
                "fb1", "social", 0.5, "keyword", False
            )

        self.assertEqual(mock_client_cls.return_value.post.call_count, 1)
        mock_sleep.assert_not_called()


if __name__ == "__main__":
    unittest.main()

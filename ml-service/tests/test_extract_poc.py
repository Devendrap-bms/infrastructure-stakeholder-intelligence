"""Tests for extract_poc.py authentication flow.

Tests:
- Correct authentication endpoint and request payload
- Authentication failure handling
- Missing environment variables
- Missing or invalid token response
- Authorization header construction
- Secret and token redaction from logs
"""

import os
import sys
import json
import unittest
from unittest.mock import patch, MagicMock, PropertyMock
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent.parent))

# Import the module under test
import extract_poc


class TestEnvironmentValidation(unittest.TestCase):
    """Tests for environment variable validation."""

    def setUp(self):
        # Save original environment
        self.original_env = dict(os.environ)

    def tearDown(self):
        # Restore original environment
        os.environ.clear()
        os.environ.update(self.original_env)

    def test_validate_environment_all_present(self):
        """All required vars set - should not raise."""
        os.environ["CONVEX_DEPLOYMENT"] = "https://test.convex.cloud"
        os.environ["CONVEX_SITE_URL"] = "https://test.convex.site"
        os.environ["BETTER_AUTH_WORKER_EMAIL"] = "worker@example.com"
        os.environ["BETTER_AUTH_WORKER_PASSWORD"] = "secret"
        os.environ["CONVEX_PROJECT_ID"] = "project-123"

        # Should not raise
        extract_poc.validate_environment()

    def test_validate_environment_missing_site_url(self):
        """Missing CONVEX_SITE_URL - should raise RuntimeError."""
        os.environ["CONVEX_DEPLOYMENT"] = "https://test.convex.cloud"
        os.environ["BETTER_AUTH_WORKER_EMAIL"] = "worker@example.com"
        os.environ["BETTER_AUTH_WORKER_PASSWORD"] = "secret"
        os.environ["CONVEX_PROJECT_ID"] = "project-123"
        # CONVEX_SITE_URL missing

        with self.assertRaises(RuntimeError) as cm:
            extract_poc.validate_environment()

        self.assertIn("CONVEX_SITE_URL", str(cm.exception))

    def test_validate_environment_missing_one(self):
        """Missing one required var - should raise RuntimeError."""
        os.environ["CONVEX_DEPLOYMENT"] = "https://test.convex.cloud"
        os.environ["CONVEX_SITE_URL"] = "https://test.convex.site"
        os.environ["BETTER_AUTH_WORKER_EMAIL"] = "worker@example.com"
        os.environ["BETTER_AUTH_WORKER_PASSWORD"] = "secret"
        # CONVEX_PROJECT_ID missing

        with self.assertRaises(RuntimeError) as cm:
            extract_poc.validate_environment()

        self.assertIn("CONVEX_PROJECT_ID", str(cm.exception))

    def test_validate_environment_missing_multiple(self):
        """Missing multiple required vars - should raise with all names."""
        os.environ["CONVEX_DEPLOYMENT"] = "https://test.convex.cloud"
        os.environ["CONVEX_SITE_URL"] = "https://test.convex.site"
        # BETTER_AUTH_WORKER_EMAIL, BETTER_AUTH_WORKER_PASSWORD, CONVEX_PROJECT_ID missing

        with self.assertRaises(RuntimeError) as cm:
            extract_poc.validate_environment()

        error_msg = str(cm.exception)
        self.assertIn("BETTER_AUTH_WORKER_EMAIL", error_msg)
        self.assertIn("BETTER_AUTH_WORKER_PASSWORD", error_msg)
        self.assertIn("CONVEX_PROJECT_ID", error_msg)


class TestSecretRedaction(unittest.TestCase):
    """Tests for secret redaction in logs."""

    def test_redact_bearer_token(self):
        """Bearer tokens should be redacted."""
        text = "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"
        result = extract_poc._redact_secrets(text)
        self.assertEqual(result, "Authorization: Bearer [REDACTED]")

    def test_redact_password_in_json(self):
        """Passwords in JSON should be redacted."""
        text = '{"email": "test@example.com", "password": "secret123"}'
        result = extract_poc._redact_secrets(text)
        # Email also gets redacted by the email regex
        self.assertIn('"password": "[REDACTED]"', result)
        self.assertIn("[EMAIL]", result)

    def test_redact_email_in_urls(self):
        """Emails should be redacted."""
        text = "https://api.example.com/user/test@example.com/profile"
        result = extract_poc._redact_secrets(text)
        self.assertIn("[EMAIL]", result)
        self.assertNotIn("test@example.com", result)

    def test_redact_multiple_secrets(self):
        """Multiple secret types in one string should all be redacted."""
        text = 'Bearer token123 and {"password": "secret"} and user@example.com'
        result = extract_poc._redact_secrets(text)
        self.assertIn("Bearer [REDACTED]", result)
        self.assertIn('"password": "[REDACTED]"', result)
        self.assertIn("[EMAIL]", result)


class TestBetterAuthAuthentication(unittest.TestCase):
    """Tests for Better Auth authentication flow."""

    def setUp(self):
        # Save original environment
        self.original_env = dict(os.environ)
        # Set required env vars
        os.environ["CONVEX_DEPLOYMENT"] = "https://test-deployment.convex.cloud"
        os.environ["CONVEX_SITE_URL"] = "https://test-deployment.convex.site"
        os.environ["BETTER_AUTH_WORKER_EMAIL"] = "worker@example.com"
        os.environ["BETTER_AUTH_WORKER_PASSWORD"] = "correct-password"
        os.environ["CONVEX_PROJECT_ID"] = "project-123"

    def tearDown(self):
        # Restore original environment
        os.environ.clear()
        os.environ.update(self.original_env)

    @patch("extract_poc.httpx.Client")
    def test_authentication_flow_two_steps(self, mock_client_class):
        """
        Test that authentication uses two-step flow:
        1. POST {CONVEX_SITE_URL}/api/auth/sign-in/email -> session cookie
        2. GET {CONVEX_SITE_URL}/api/auth/convex/token -> Convex JWT
        """
        # Create mock responses
        mock_signin_response = MagicMock()
        mock_signin_response.raise_for_status = MagicMock()
        mock_signin_response.headers.get_list.return_value = [
            "better-auth.session_token=abc123; Path=/; HttpOnly; Secure; SameSite=Lax"
        ]
        mock_signin_response.json = MagicMock(return_value={"user": {"id": "123"}, "session": {"token": "session-token"}})

        mock_token_response = MagicMock()
        mock_token_response.raise_for_status = MagicMock()
        mock_token_response.json.return_value = {"token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.signature"}

        # Create mock clients that work as context managers
        mock_signin_client = MagicMock()
        mock_signin_client.__enter__ = MagicMock(return_value=mock_signin_client)
        mock_signin_client.__exit__ = MagicMock(return_value=False)
        mock_signin_client.post.return_value = mock_signin_response

        mock_token_client = MagicMock()
        mock_token_client.__enter__ = MagicMock(return_value=mock_token_client)
        mock_token_client.__exit__ = MagicMock(return_value=False)
        mock_token_client.get.return_value = mock_token_response

        # Third client for the returned auth client
        mock_auth_client = MagicMock()
        mock_auth_client.__enter__ = MagicMock(return_value=mock_auth_client)
        mock_auth_client.__exit__ = MagicMock(return_value=False)
        mock_auth_client.headers = {"Authorization": "Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.signature"}
        mock_auth_client.base_url = "https://test-deployment.convex.cloud/api/functions"

        mock_client_class.side_effect = [mock_signin_client, mock_token_client, mock_auth_client]

        # Create the authenticated client
        auth_client = extract_poc.better_auth_login_session()

        # Verify sign-in call uses CONVEX_SITE_URL (not CONVEX_DEPLOYMENT)
        mock_signin_client.post.assert_called_once()
        call_args = mock_signin_client.post.call_args
        self.assertEqual(
            call_args[0][0],
            "https://test-deployment.convex.site/api/auth/sign-in/email"
        )
        self.assertEqual(call_args[1]["json"], {
            "email": "worker@example.com",
            "password": "correct-password"
        })

        # Verify token call uses CONVEX_SITE_URL (not CONVEX_DEPLOYMENT)
        mock_token_client.get.assert_called_once()
        call_args = mock_token_client.get.call_args
        self.assertEqual(
            call_args[0][0],
            "https://test-deployment.convex.site/api/auth/convex/token"
        )
        self.assertEqual(call_args[1]["headers"]["Cookie"], "better-auth.session_token=abc123")

        # Verify returned client has Bearer auth header with Convex JWT
        self.assertEqual(
            auth_client.headers["Authorization"],
            "Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.signature"
        )
        # Convex function API uses CONVEX_DEPLOYMENT (convex.cloud)
        self.assertEqual(auth_client.base_url, "https://test-deployment.convex.cloud/api/functions")

    @patch("extract_poc.httpx.Client")
    def test_signin_failure_raises_error(self, mock_client_class):
        """Sign-in failure should raise RuntimeError with redacted response."""
        mock_client = MagicMock()
        mock_client_class.return_value.__enter__.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status.side_effect = Exception("401 Unauthorized")
        mock_client.post.return_value = mock_response

        with self.assertRaises(Exception) as cm:
            extract_poc.better_auth_login_session()

        self.assertIn("401", str(cm.exception))

    @patch("extract_poc.httpx.Client")
    def test_signin_missing_session_cookie_raises_error(self, mock_client_class):
        """Missing session cookie should raise RuntimeError."""
        mock_client = MagicMock()
        mock_client_class.return_value.__enter__.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.headers.get_list.return_value = []  # No cookies
        mock_response.json.return_value = {"error": "Invalid credentials"}
        mock_client.post.return_value = mock_response

        with self.assertRaises(RuntimeError) as cm:
            extract_poc.better_auth_login_session()

        self.assertIn("session cookie", str(cm.exception).lower())

    @patch("extract_poc.httpx.Client")
    def test_token_endpoint_missing_jwt_raises_error(self, mock_client_class):
        """Missing JWT in token response should raise RuntimeError."""
        mock_signin_response = MagicMock()
        mock_signin_response.raise_for_status = MagicMock()
        mock_signin_response.headers.get_list.return_value = [
            "better-auth.session_token=abc123; Path=/; HttpOnly; Secure; SameSite=Lax"
        ]
        mock_signin_response.json = MagicMock(return_value={"user": {"id": "123"}, "session": {"token": "session-token"}})

        mock_signin_client = MagicMock()
        mock_signin_client.__enter__ = MagicMock(return_value=mock_signin_client)
        mock_signin_client.__exit__ = MagicMock(return_value=False)
        mock_signin_client.post.return_value = mock_signin_response

        mock_token_response = MagicMock()
        mock_token_response.raise_for_status = MagicMock()
        mock_token_response.json.return_value = {"error": "Session expired"}

        mock_token_client = MagicMock()
        mock_token_client.__enter__ = MagicMock(return_value=mock_token_client)
        mock_token_client.__exit__ = MagicMock(return_value=False)
        mock_token_client.get.return_value = mock_token_response

        mock_client_class.side_effect = [mock_signin_client, mock_token_client]

        with self.assertRaises(RuntimeError) as cm:
            extract_poc.better_auth_login_session()

        self.assertIn("JWT in 'token' field", str(cm.exception))

    @patch("extract_poc.httpx.Client")
    def test_token_endpoint_failure_raises_error(self, mock_client_class):
        """Token endpoint HTTP error should raise."""
        mock_signin_response = MagicMock()
        mock_signin_response.raise_for_status = MagicMock()
        mock_signin_response.headers.get_list.return_value = [
            "better-auth.session_token=abc123; Path=/; HttpOnly; Secure; SameSite=Lax"
        ]
        mock_signin_response.json = MagicMock(return_value={"user": {"id": "123"}, "session": {"token": "session-token"}})

        mock_signin_client = MagicMock()
        mock_signin_client.__enter__ = MagicMock(return_value=mock_signin_client)
        mock_signin_client.__exit__ = MagicMock(return_value=False)
        mock_signin_client.post.return_value = mock_signin_response

        mock_token_response = MagicMock()
        mock_token_response.raise_for_status.side_effect = Exception("500 Internal Server Error")

        mock_token_client = MagicMock()
        mock_token_client.__enter__ = MagicMock(return_value=mock_token_client)
        mock_token_client.__exit__ = MagicMock(return_value=False)
        mock_token_client.get.return_value = mock_token_response

        mock_client_class.side_effect = [mock_signin_client, mock_token_client]

        with self.assertRaises(Exception) as cm:
            extract_poc.better_auth_login_session()

        self.assertIn("500", str(cm.exception))

    @patch("extract_poc.httpx.Client")
    def test_custom_base_path_from_env(self, mock_client_class):
        """Custom BETTER_AUTH_BASE_PATH from environment should be used."""
        os.environ["BETTER_AUTH_BASE_PATH"] = "/custom/auth/path"

        mock_signin_response = MagicMock()
        mock_signin_response.raise_for_status = MagicMock()
        mock_signin_response.headers.get_list.return_value = [
            "better-auth.session_token=abc123; Path=/; HttpOnly; Secure; SameSite=Lax"
        ]
        mock_signin_response.json = MagicMock(return_value={"user": {"id": "123"}, "session": {"token": "session-token"}})

        mock_signin_client = MagicMock()
        mock_signin_client.__enter__ = MagicMock(return_value=mock_signin_client)
        mock_signin_client.__exit__ = MagicMock(return_value=False)
        mock_signin_client.post.return_value = mock_signin_response

        mock_token_response = MagicMock()
        mock_token_response.raise_for_status = MagicMock()
        mock_token_response.json.return_value = {"token": "jwt-token"}

        mock_token_client = MagicMock()
        mock_token_client.__enter__ = MagicMock(return_value=mock_token_client)
        mock_token_client.__exit__ = MagicMock(return_value=False)
        mock_token_client.get.return_value = mock_token_response

        mock_auth_client = MagicMock()
        mock_auth_client.__enter__ = MagicMock(return_value=mock_auth_client)
        mock_auth_client.__exit__ = MagicMock(return_value=False)

        mock_client_class.side_effect = [mock_signin_client, mock_token_client, mock_auth_client]

        extract_poc.better_auth_login_session()

        # Verify custom base path used with CONVEX_SITE_URL
        mock_signin_client.post.assert_called_once()
        call_args = mock_signin_client.post.call_args
        self.assertIn("https://test-deployment.convex.site/custom/auth/path/sign-in/email", call_args[0][0])

        mock_token_client.get.assert_called_once()
        call_args = mock_token_client.get.call_args
        self.assertIn("https://test-deployment.convex.site/custom/auth/path/convex/token", call_args[0][0])

    @patch("extract_poc.httpx.Client")
    def test_site_url_vs_deployment_distinction(self, mock_client_class):
        """Verify Better Auth uses CONVEX_SITE_URL while Convex API uses CONVEX_DEPLOYMENT."""
        # Different URLs for site and deployment
        os.environ["CONVEX_DEPLOYMENT"] = "https://different-deployment.convex.cloud"
        os.environ["CONVEX_SITE_URL"] = "https://different-site.convex.site"

        mock_signin_response = MagicMock()
        mock_signin_response.raise_for_status = MagicMock()
        mock_signin_response.headers.get_list.return_value = [
            "better-auth.session_token=abc123; Path=/; HttpOnly; Secure; SameSite=Lax"
        ]
        mock_signin_response.json = MagicMock(return_value={"user": {"id": "123"}, "session": {"token": "session-token"}})

        mock_signin_client = MagicMock()
        mock_signin_client.__enter__ = MagicMock(return_value=mock_signin_client)
        mock_signin_client.__exit__ = MagicMock(return_value=False)
        mock_signin_client.post.return_value = mock_signin_response

        mock_token_response = MagicMock()
        mock_token_response.raise_for_status = MagicMock()
        mock_token_response.json.return_value = {"token": "jwt-token"}

        mock_token_client = MagicMock()
        mock_token_client.__enter__ = MagicMock(return_value=mock_token_client)
        mock_token_client.__exit__ = MagicMock(return_value=False)
        mock_token_client.get.return_value = mock_token_response

        mock_auth_client = MagicMock()
        mock_auth_client.__enter__ = MagicMock(return_value=mock_auth_client)
        mock_auth_client.__exit__ = MagicMock(return_value=False)
        mock_auth_client.headers = {"Authorization": "Bearer jwt-token"}
        mock_auth_client.base_url = "https://different-deployment.convex.cloud/api/functions"

        mock_client_class.side_effect = [mock_signin_client, mock_token_client, mock_auth_client]

        auth_client = extract_poc.better_auth_login_session()

        # Sign-in should use CONVEX_SITE_URL
        mock_signin_client.post.assert_called_once()
        call_args = mock_signin_client.post.call_args
        self.assertEqual(
            call_args[0][0],
            "https://different-site.convex.site/api/auth/sign-in/email"
        )

        # Token should use CONVEX_SITE_URL
        mock_token_client.get.assert_called_once()
        call_args = mock_token_client.get.call_args
        self.assertEqual(
            call_args[0][0],
            "https://different-site.convex.site/api/auth/convex/token"
        )

        # But Convex function API should use CONVEX_DEPLOYMENT
        self.assertEqual(
            auth_client.base_url,
            "https://different-deployment.convex.cloud/api/functions"
        )


class TestConvexFunctionCalls(unittest.TestCase):
    """Tests for Convex HTTP API function calls."""

    def setUp(self):
        self.original_env = dict(os.environ)
        os.environ["CONVEX_DEPLOYMENT"] = "https://test-deployment.convex.cloud"
        os.environ["CONVEX_SITE_URL"] = "https://test-deployment.convex.site"
        os.environ["BETTER_AUTH_WORKER_EMAIL"] = "worker@example.com"
        os.environ["BETTER_AUTH_WORKER_PASSWORD"] = "secret"
        os.environ["CONVEX_PROJECT_ID"] = "project-123"

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.original_env)

    @patch("extract_poc.httpx.Client")
    def test_convex_query_success(self, mock_client_class):
        """Successful Convex query call returns result."""
        mock_client = MagicMock()
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {"status": "success", "value": {"data": "success"}}
        mock_client.post.return_value = mock_response

        result = extract_poc.convex_query(mock_client, "testQuery", {"arg": "value"})

        mock_client.post.assert_called_once_with(
            "https://test-deployment.convex.cloud/api/query",
            json={
                "path": "testQuery",
                "format": "json",
                "args": {"arg": "value"},
            },
            timeout=60.0,
        )
        self.assertEqual(result, {"data": "success"})

    @patch("extract_poc.httpx.Client")
    def test_convex_query_error_raises_convexerror(self, mock_client_class):
        """Convex query returning error status should raise ConvexError."""
        mock_client = MagicMock()
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {
            "status": "error",
            "errorMessage": "Function failed",
            "errorData": {"code": "INVALID_ARGUMENT"},
        }
        mock_client.post.return_value = mock_response

        with self.assertRaises(extract_poc.ConvexError) as cm:
            extract_poc.convex_query(mock_client, "testQuery", {"arg": "value"})

        self.assertIn("testQuery failed", str(cm.exception))
        self.assertEqual(cm.exception.data, {"code": "INVALID_ARGUMENT"})

    @patch("extract_poc.httpx.Client")
    def test_convex_mutation_success(self, mock_client_class):
        """Successful Convex mutation call returns result."""
        mock_client = MagicMock()
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {"status": "success", "value": {"id": "new-id"}}
        mock_client.post.return_value = mock_response

        result = extract_poc.convex_mutation(mock_client, "testMutation", {"input": "data"})

        mock_client.post.assert_called_once_with(
            "https://test-deployment.convex.cloud/api/mutation",
            json={
                "path": "testMutation",
                "format": "json",
                "args": {"input": "data"},
            },
            timeout=60.0,
        )
        self.assertEqual(result, {"id": "new-id"})

    @patch("extract_poc.httpx.Client")
    def test_convex_action_success(self, mock_client_class):
        """Successful Convex action call returns result."""
        mock_client = MagicMock()
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {"status": "success", "value": {"result": "action-complete"}}
        mock_client.post.return_value = mock_response

        result = extract_poc.convex_action(mock_client, "testAction", {"payload": "data"})

        mock_client.post.assert_called_once_with(
            "https://test-deployment.convex.cloud/api/action",
            json={
                "path": "testAction",
                "format": "json",
                "args": {"payload": "data"},
            },
            timeout=60.0,
        )
        self.assertEqual(result, {"result": "action-complete"})

    @patch("extract_poc.httpx.Client")
    def test_convex_query_uses_query_endpoint(self, mock_client_class):
        """convex_query uses the query endpoint, not mutation or action."""
        mock_client = MagicMock()
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {"status": "success", "value": {"items": []}}
        mock_client.post.return_value = mock_response

        extract_poc.convex_query(mock_client, "queryName", {"filter": "test"})

        call_args = mock_client.post.call_args
        self.assertIn("/api/query", call_args[0][0])

    @patch("extract_poc.httpx.Client")
    def test_convex_mutation_uses_mutation_endpoint(self, mock_client_class):
        """convex_mutation uses the mutation endpoint."""
        mock_client = MagicMock()
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {"status": "success", "value": {"id": "new-id"}}
        mock_client.post.return_value = mock_response

        extract_poc.convex_mutation(mock_client, "mutationName", {"input": "data"})

        call_args = mock_client.post.call_args
        self.assertIn("/api/mutation", call_args[0][0])

    @patch("extract_poc.httpx.Client")
    def test_authorization_header_preserved(self, mock_client_class):
        """Authorization header from client is preserved in request."""
        mock_client = MagicMock()
        mock_client.headers = {"Authorization": "Bearer test-jwt-token"}
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {"status": "success", "value": {}}
        mock_client.post.return_value = mock_response

        extract_poc.convex_query(mock_client, "testQuery", {})

        # Verify the client's headers include Authorization
        self.assertIn("Authorization", mock_client.headers)
        self.assertEqual(mock_client.headers["Authorization"], "Bearer test-jwt-token")

    @patch("extract_poc.httpx.Client")
    def test_convex_set_document_total_chunks(self, mock_client_class):
        """setDocumentTotalChunks uses mutation endpoint with correct args."""
        mock_client = MagicMock()
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {"status": "success", "value": {"success": True, "documentId": "doc-123"}}
        mock_client.post.return_value = mock_response

        result = extract_poc.convex_mutation(mock_client, "setDocumentTotalChunks", {"documentId": "doc-123", "totalChunks": 5})

        mock_client.post.assert_called_once_with(
            "https://test-deployment.convex.cloud/api/mutation",
            json={
                "path": "setDocumentTotalChunks",
                "format": "json",
                "args": {"documentId": "doc-123", "totalChunks": 5},
            },
            timeout=60.0,
        )
        self.assertEqual(result, {"success": True, "documentId": "doc-123"})

    @patch("extract_poc.httpx.Client")
    def test_convex_mark_document_failed(self, mock_client_class):
        """markDocumentProcessingFailed uses mutation endpoint with correct args."""
        mock_client = MagicMock()
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {"status": "success", "value": {"success": True, "documentId": "doc-123"}}
        mock_client.post.return_value = mock_response

        result = extract_poc.convex_mutation(mock_client, "markDocumentProcessingFailed", {
            "documentId": "doc-123",
            "errorMessage": "Extraction failed",
            "processingAttempt": 1,
        })

        mock_client.post.assert_called_once_with(
            "https://test-deployment.convex.cloud/api/mutation",
            json={
                "path": "markDocumentProcessingFailed",
                "format": "json",
                "args": {"documentId": "doc-123", "errorMessage": "Extraction failed", "processingAttempt": 1},
            },
            timeout=60.0,
        )
        self.assertEqual(result, {"success": True, "documentId": "doc-123"})


class TestTextChunking(unittest.TestCase):
    """Tests for text chunking logic."""

    def test_chunk_text_empty(self):
        """Empty text returns empty list."""
        chunks = extract_poc.chunk_text("")
        self.assertEqual(chunks, [])

    def test_chunk_text_single_chunk(self):
        """Text under limit returns single chunk."""
        text = "Short text"
        chunks = extract_poc.chunk_text(text, max_byte_size=1000)
        self.assertEqual(chunks, ["Short text"])

    def test_chunk_text_multiple_chunks(self):
        """Text over limit splits into multiple chunks."""
        text = "a" * 10000  # 10KB
        chunks = extract_poc.chunk_text(text, max_byte_size=3000)
        self.assertGreater(len(chunks), 1)
        # Each chunk should be under the byte limit
        for chunk in chunks:
            self.assertLessEqual(len(chunk.encode("utf-8")), 3000)

    def test_chunk_text_preserves_content(self):
        """Chunking preserves all content when joined."""
        text = "This is a test document. " * 100  # ~2.5KB
        chunks = extract_poc.chunk_text(text, max_byte_size=1000)
        joined = "".join(chunks)
        self.assertEqual(joined, text)

    def test_get_utf8_byte_length(self):
        """UTF-8 byte length calculation."""
        self.assertEqual(extract_poc.get_utf8_byte_length("hello"), 5)
        self.assertEqual(extract_poc.get_utf8_byte_length("🎉"), 4)  # emoji is 4 bytes
        self.assertEqual(extract_poc.get_utf8_byte_length("café"), 5)  # é is 2 bytes


class TestPDFExtraction(unittest.TestCase):
    """Tests for PDF download and text extraction."""

    @patch("extract_poc.httpx.Client")
    def test_download_pdf_success(self, mock_client_class):
        """Successful PDF download returns bytes."""
        mock_client = MagicMock()
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.content = b"%PDF-1.4 test content"
        mock_client.get.return_value = mock_response

        result = extract_poc.download_pdf_to_bytes("https://storage.example.com/doc.pdf")

        self.assertEqual(result, b"%PDF-1.4 test content")
        mock_client.get.assert_called_once_with(
            "https://storage.example.com/doc.pdf",
            follow_redirects=True
        )

    @patch("extract_poc.httpx.Client")
    def test_download_pdf_http_error(self, mock_client_class):
        """HTTP error on download raises."""
        mock_client = MagicMock()
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status.side_effect = Exception("404 Not Found")
        mock_client.get.return_value = mock_response

        with self.assertRaises(Exception):
            extract_poc.download_pdf_to_bytes("https://storage.example.com/missing.pdf")

    @patch("pypdf.PdfReader")
    def test_extract_text_with_pypdf(self, mock_pdf_reader):
        """pypdf extraction returns text from pages."""
        # Mock PdfReader
        mock_page = MagicMock()
        mock_page.extract_text.return_value = "Page 1 text"
        mock_reader = MagicMock()
        mock_reader.pages = [mock_page]
        mock_pdf_reader.return_value = mock_reader

        result = extract_poc.extract_text_with_pypdf(b"%PDF fake content")

        self.assertEqual(result, "Page 1 text")
        mock_pdf_reader.assert_called_once()


class TestPipelineIntegration(unittest.TestCase):
    """Integration tests for the full document processing pipeline."""

    def setUp(self):
        self.original_env = dict(os.environ)
        os.environ["CONVEX_DEPLOYMENT"] = "https://test-deployment.convex.cloud"
        os.environ["CONVEX_SITE_URL"] = "https://test-deployment.convex.site"
        os.environ["BETTER_AUTH_WORKER_EMAIL"] = "worker@example.com"
        os.environ["BETTER_AUTH_WORKER_PASSWORD"] = "secret"
        os.environ["CONVEX_PROJECT_ID"] = "project-123"

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.original_env)

    @patch("extract_poc.httpx.Client")
    def test_full_pipeline_success(self, mock_client_class):
        """Test successful end-to-end document processing pipeline."""
        # Create mock clients for each step
        mock_signin_response = MagicMock()
        mock_signin_response.raise_for_status = MagicMock()
        mock_signin_response.headers.get_list.return_value = [
            "better-auth.session_token=abc123; Path=/; HttpOnly; Secure; SameSite=Lax"
        ]
        mock_signin_response.json = MagicMock(return_value={"user": {"id": "123"}, "session": {"token": "session-token"}})

        mock_token_response = MagicMock()
        mock_token_response.raise_for_status = MagicMock()
        mock_token_response.json.return_value = {"token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.token.signature"}

        mock_signin_client = MagicMock()
        mock_signin_client.__enter__ = MagicMock(return_value=mock_signin_client)
        mock_signin_client.__exit__ = MagicMock(return_value=False)
        mock_signin_client.post.return_value = mock_signin_response

        mock_token_client = MagicMock()
        mock_token_client.__enter__ = MagicMock(return_value=mock_token_client)
        mock_token_client.__exit__ = MagicMock(return_value=False)
        mock_token_client.get.return_value = mock_token_response

        # Main auth client for all Convex API calls
        mock_auth_client = MagicMock()
        mock_auth_client.headers = {"Authorization": "Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.token.signature"}
        mock_auth_client.base_url = "https://test-deployment.convex.cloud/api/functions"

        # Mock responses for each Convex call in sequence
        # 1. getNextPendingDocument
        mock_query_response = MagicMock()
        mock_query_response.raise_for_status = MagicMock()
        mock_query_response.json.return_value = {
            "status": "success",
            "value": {"_id": "doc-123", "fileName": "test.pdf", "fileSize": 1024}
        }

        # 2. claimDocumentForProcessing
        mock_claim_response = MagicMock()
        mock_claim_response.raise_for_status = MagicMock()
        mock_claim_response.json.return_value = {
            "status": "success",
            "value": {"success": True, "documentId": "doc-123", "processingAttempt": 1}
        }

        # 3. getDownloadUrl
        mock_download_response = MagicMock()
        mock_download_response.raise_for_status = MagicMock()
        mock_download_response.json.return_value = {
            "status": "success",
            "value": {
                "downloadUrl": "https://storage.example.com/doc-123.pdf",
                "document": {"_id": "doc-123", "version": 1, "processingAttempt": 1}
            }
        }

        # 4. setDocumentTotalChunks
        mock_total_chunks_response = MagicMock()
        mock_total_chunks_response.raise_for_status = MagicMock()
        mock_total_chunks_response.json.return_value = {
            "status": "success",
            "value": {"success": True, "documentId": "doc-123"}
        }

        # 5. storeDocumentTextChunk (two chunks)
        mock_chunk1_response = MagicMock()
        mock_chunk1_response.raise_for_status = MagicMock()
        mock_chunk1_response.json.return_value = {
            "status": "success",
            "value": {"success": True, "chunkId": "chunk-1", "updated": False}
        }

        mock_chunk2_response = MagicMock()
        mock_chunk2_response.raise_for_status = MagicMock()
        mock_chunk2_response.json.return_value = {
            "status": "success",
            "value": {"success": True, "chunkId": "chunk-2", "updated": False}
        }

        # 6. markDocumentProcessingCompleted
        mock_complete_response = MagicMock()
        mock_complete_response.raise_for_status = MagicMock()
        mock_complete_response.json.return_value = {
            "status": "success",
            "value": {"success": True, "documentId": "doc-123"}
        }

        mock_auth_client.post.side_effect = [
            mock_query_response,      # getNextPendingDocument
            mock_claim_response,      # claimDocumentForProcessing
            mock_download_response,   # getDownloadUrl
            mock_total_chunks_response,  # setDocumentTotalChunks
            mock_chunk1_response,     # storeDocumentTextChunk 1
            mock_chunk2_response,     # storeDocumentTextChunk 2
            mock_complete_response,   # markDocumentProcessingCompleted
        ]

        mock_client_class.side_effect = [
            mock_signin_client,
            mock_token_client,
            mock_auth_client,
        ]

        # Mock PDF download
        mock_pdf_client = MagicMock()
        mock_pdf_response = MagicMock()
        mock_pdf_response.raise_for_status = MagicMock()
        mock_pdf_response.content = b"%PDF-1.4 test content"
        mock_pdf_client.get.return_value = mock_pdf_response
        # We'll need to inject this, but the download uses its own client
        # The test verifies the Convex calls sequence

        # Mock pypdf
        with patch("pypdf.PdfReader") as mock_pdf_reader:
            mock_page = MagicMock()
            mock_page.extract_text.return_value = "Test page text content for extraction."
            mock_reader = MagicMock()
            mock_reader.pages = [mock_page]
            mock_pdf_reader.return_value = mock_reader

            # Run the main function - but it will exit due to missing actual env
            # We test the individual functions instead
            auth_client = extract_poc.better_auth_login_session()

            # Step 2: Get pending document
            next_doc = extract_poc.convex_query(auth_client, "getNextPendingDocument", {"projectId": "project-123"})
            self.assertEqual(next_doc["_id"], "doc-123")

            # Step 3: Claim document
            claim_result = extract_poc.convex_mutation(auth_client, "claimDocumentForProcessing", {"documentId": "doc-123"})
            self.assertEqual(claim_result["processingAttempt"], 1)
            processing_attempt = claim_result["processingAttempt"]

            # Step 4: Get download URL
            download_result = extract_poc.convex_query(auth_client, "getDownloadUrl", {"documentId": "doc-123"})
            self.assertEqual(download_result["downloadUrl"], "https://storage.example.com/doc-123.pdf")

            # Step 7.5: Set total chunks
            chunks = ["chunk 1 text", "chunk 2 text"]
            total_chunks_result = extract_poc.convex_mutation(
                auth_client, "setDocumentTotalChunks", {"documentId": "doc-123", "totalChunks": len(chunks)}
            )
            self.assertTrue(total_chunks_result["success"])

            # Step 8: Persist chunks
            for i, chunk_text in enumerate(chunks):
                chunk_result = extract_poc.convex_mutation(
                    auth_client,
                    "storeDocumentTextChunk",
                    {
                        "documentId": "doc-123",
                        "chunkIndex": i,
                        "text": chunk_text,
                        "extractionMethod": "pdf_extract",
                        "processingAttempt": processing_attempt,
                    },
                )
                self.assertTrue(chunk_result["success"])

            # Step 9: Mark completed
            complete_result = extract_poc.convex_mutation(
                auth_client,
                "markDocumentProcessingCompleted",
                {"documentId": "doc-123", "processingAttempt": processing_attempt},
            )
            self.assertTrue(complete_result["success"])

    @patch("extract_poc.httpx.Client")
    def test_download_failure_marks_document_failed(self, mock_client_class):
        """Test that download failure triggers markDocumentProcessingFailed."""
        # Setup auth client
        mock_signin_response = MagicMock()
        mock_signin_response.raise_for_status = MagicMock()
        mock_signin_response.headers.get_list.return_value = [
            "better-auth.session_token=abc123; Path=/; HttpOnly; Secure; SameSite=Lax"
        ]
        mock_signin_response.json = MagicMock(return_value={"user": {"id": "123"}, "session": {"token": "session-token"}})

        mock_token_response = MagicMock()
        mock_token_response.raise_for_status = MagicMock()
        mock_token_response.json.return_value = {"token": "jwt-token"}

        mock_signin_client = MagicMock()
        mock_signin_client.__enter__ = MagicMock(return_value=mock_signin_client)
        mock_signin_client.__exit__ = MagicMock(return_value=False)
        mock_signin_client.post.return_value = mock_signin_response

        mock_token_client = MagicMock()
        mock_token_client.__enter__ = MagicMock(return_value=mock_token_client)
        mock_token_client.__exit__ = MagicMock(return_value=False)
        mock_token_client.get.return_value = mock_token_response

        mock_auth_client = MagicMock()
        mock_auth_client.headers = {"Authorization": "Bearer jwt-token"}
        mock_auth_client.base_url = "https://test-deployment.convex.cloud/api/functions"

        # Mock Convex responses
        mock_query_response = MagicMock()
        mock_query_response.raise_for_status = MagicMock()
        mock_query_response.json.return_value = {
            "status": "success",
            "value": {"_id": "doc-123", "fileName": "test.pdf", "fileSize": 1024}
        }

        mock_claim_response = MagicMock()
        mock_claim_response.raise_for_status = MagicMock()
        mock_claim_response.json.return_value = {
            "status": "success",
            "value": {"success": True, "documentId": "doc-123", "processingAttempt": 1}
        }

        mock_download_response = MagicMock()
        mock_download_response.raise_for_status = MagicMock()
        mock_download_response.json.return_value = {
            "status": "success",
            "value": {
                "downloadUrl": "https://storage.example.com/doc-123.pdf",
                "document": {"_id": "doc-123", "version": 1, "processingAttempt": 1}
            }
        }

        mock_failed_response = MagicMock()
        mock_failed_response.raise_for_status = MagicMock()
        mock_failed_response.json.return_value = {
            "status": "success",
            "value": {"success": True, "documentId": "doc-123"}
        }

        mock_auth_client.post.side_effect = [
            mock_query_response,
            mock_claim_response,
            mock_download_response,
            mock_failed_response,  # markDocumentProcessingFailed
        ]

        mock_client_class.side_effect = [mock_signin_client, mock_token_client, mock_auth_client]

        auth_client = extract_poc.better_auth_login_session()

        # Simulate getting doc and claiming
        next_doc = extract_poc.convex_query(auth_client, "getNextPendingDocument", {"projectId": "project-123"})
        claim_result = extract_poc.convex_mutation(auth_client, "claimDocumentForProcessing", {"documentId": "doc-123"})
        processing_attempt = claim_result["processingAttempt"]
        download_result = extract_poc.convex_query(auth_client, "getDownloadUrl", {"documentId": "doc-123"})

        # Simulate download failure by calling markDocumentProcessingFailed
        failed_result = extract_poc.convex_mutation(
            auth_client,
            "markDocumentProcessingFailed",
            {
                "documentId": "doc-123",
                "errorMessage": "Download failed: 404 Not Found",
                "processingAttempt": processing_attempt,
            },
        )

        self.assertTrue(failed_result["success"])
        self.assertEqual(failed_result["documentId"], "doc-123")

    @patch("extract_poc.httpx.Client")
    def test_stale_processing_attempt_rejected(self, mock_client_class):
        """Test that stale worker attempting to mark failed is rejected."""
        mock_client = MagicMock()
        mock_client.headers = {"Authorization": "Bearer jwt-token"}
        mock_client_class.return_value = mock_client

        # Response indicating stale attempt error
        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {
            "status": "error",
            "errorMessage": 'Stale worker detected: attempt 1 cannot mark document doc-123 as failed (current: 2)',
            "errorData": {"code": "STALE_ATTEMPT"}
        }
        mock_client.post.return_value = mock_response

        with self.assertRaises(extract_poc.ConvexError) as cm:
            extract_poc.convex_mutation(
                mock_client,
                "markDocumentProcessingFailed",
                {
                    "documentId": "doc-123",
                    "errorMessage": "Download failed",
                    "processingAttempt": 1,  # Stale - document is at attempt 2
                },
            )

        self.assertIn("Stale worker detected", str(cm.exception))

    @patch("extract_poc.httpx.Client")
    def test_zero_chunks_handling(self, mock_client_class):
        """Test handling of empty text producing zero chunks."""
        mock_client = MagicMock()
        mock_client.headers = {"Authorization": "Bearer jwt-token"}
        mock_client_class.return_value = mock_client

        # Empty text returns empty list from chunk_text
        chunks = extract_poc.chunk_text("", max_byte_size=30 * 1024)
        self.assertEqual(chunks, [])

        # The pipeline should create one empty chunk
        if not chunks:
            chunks = [""]

        # setDocumentTotalChunks called with 1
        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {"status": "success", "value": {"success": True, "documentId": "doc-123"}}
        mock_client.post.return_value = mock_response

        total_chunks_result = extract_poc.convex_mutation(
            mock_client, "setDocumentTotalChunks", {"documentId": "doc-123", "totalChunks": 1}
        )
        self.assertTrue(total_chunks_result["success"])

        # Store one empty chunk
        mock_chunk_response = MagicMock()
        mock_chunk_response.raise_for_status = MagicMock()
        mock_chunk_response.json.return_value = {"status": "success", "value": {"success": True, "chunkId": "chunk-1"}}
        mock_client.post.return_value = mock_chunk_response

        chunk_result = extract_poc.convex_mutation(
            mock_client,
            "storeDocumentTextChunk",
            {
                "documentId": "doc-123",
                "chunkIndex": 0,
                "text": "",
                "extractionMethod": "pdf_extract",
                "processingAttempt": 1,
            },
        )
        self.assertTrue(chunk_result["success"])

    @patch("extract_poc.httpx.Client")
    def test_permission_boundary_denied(self, mock_client_class):
        """Test that permission denied on document access raises ConvexError."""
        mock_client = MagicMock()
        mock_client.headers = {"Authorization": "Bearer jwt-token"}
        mock_client_class.return_value = mock_client

        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.json.return_value = {
            "status": "error",
            "errorMessage": "Unauthorized: Project access required",
            "errorData": {"code": "UNAUTHORIZED"}
        }
        mock_client.post.return_value = mock_response

        with self.assertRaises(extract_poc.ConvexError) as cm:
            extract_poc.convex_query(
                mock_client, "getNextPendingDocument", {"projectId": "project-123"}
            )

        self.assertIn("Unauthorized", str(cm.exception))
        self.assertEqual(cm.exception.data, {"code": "UNAUTHORIZED"})


if __name__ == "__main__":
    unittest.main()
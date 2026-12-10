"""
Task 2F — Persistent Document Processing Worker

Production-ready worker for continuous document processing with:
- Controlled polling loop with configurable interval
- Bounded exponential backoff on errors
- Graceful shutdown (SIGTERM/SIGINT)
- Abandoned document recovery (lease/timeout mechanism)
- Centralized authentication with JWT token refresh
- Comprehensive logging and error visibility
- Stale worker protection via processingAttempt validation
"""

import base64
import io
import json
import os
import signal
import sys
import threading
import time
import zipfile
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional
from urllib.parse import urlsplit, urlunsplit

import httpx


# ─── Configuration ──────────────────────────────────────────────────────────

REQUIRED_ENV_VARS = [
    "CONVEX_SITE_URL",
    "BETTER_AUTH_WORKER_EMAIL",
    "BETTER_AUTH_WORKER_PASSWORD",
    "CONVEX_PROJECT_ID",
]

# Worker behavior configuration (all from env with defaults)
WORKER_POLL_INTERVAL_SECONDS = int(os.environ.get("WORKER_POLL_INTERVAL_SECONDS", "30"))
WORKER_MAX_POLL_INTERVAL_SECONDS = int(os.environ.get("WORKER_MAX_POLL_INTERVAL_SECONDS", "300"))
WORKER_BACKOFF_BASE_SECONDS = int(os.environ.get("WORKER_BACKOFF_BASE_SECONDS", "5"))
WORKER_MAX_BACKOFF_SECONDS = int(os.environ.get("WORKER_MAX_BACKOFF_SECONDS", "60"))
WORKER_MAX_RETRIES = int(os.environ.get("WORKER_MAX_RETRIES", "3"))
WORKER_ABANDONED_DOCUMENT_TIMEOUT_MINUTES = int(
    os.environ.get("WORKER_ABANDONED_DOCUMENT_TIMEOUT_MINUTES", "10")
)
WORKER_JWT_REFRESH_BUFFER_SECONDS = int(
    os.environ.get("WORKER_JWT_REFRESH_BUFFER_SECONDS", "60")
)
WORKER_HEARTBEAT_INTERVAL_SECONDS = int(os.environ.get("WORKER_HEARTBEAT_INTERVAL_SECONDS", "120"))
WORKER_PROCESSING_LEASE_MINUTES = int(os.environ.get("WORKER_PROCESSING_LEASE_MINUTES", "5"))

TARGET_CHUNK_CHARS = 10_000
MAX_CHUNK_BYTE_SIZE = 30 * 1024  # 30 KiB
BETTER_AUTH_BASE_PATH = os.environ.get("BETTER_AUTH_BASE_PATH", "/api/auth")


def _get_env_int(name: str, default: int) -> int:
    """Get integer from environment with default."""
    try:
        return int(os.environ.get(name, str(default)))
    except ValueError:
        return default


@dataclass
class WorkerConfig:
    """Worker configuration from environment."""

    convex_deployment: str
    convex_site_url: str
    convex_query_url: str
    convex_mutation_url: str
    convex_action_url: str
    better_auth_email: str
    better_auth_password: str
    project_id: str
    target_chunk_chars: int
    max_chunk_byte_size: int
    poll_interval_seconds: int
    max_poll_interval_seconds: int
    backoff_base_seconds: int
    max_backoff_seconds: int
    max_retries: int
    abandoned_timeout_minutes: int
    jwt_refresh_buffer_seconds: int
    heartbeat_interval_seconds: int
    processing_lease_minutes: int
    better_auth_base_path: str


@dataclass
class AuthState:
    """Authentication state with JWT and expiry tracking."""

    jwt: Optional[str] = None
    expires_at: Optional[float] = None
    session_cookie: Optional[str] = None

    def is_valid(self) -> bool:
        """Check if JWT is present and not expired (with buffer)."""
        if not self.jwt or not self.expires_at:
            return False
        return time.time() < (self.expires_at - self.jwt_refresh_buffer_seconds)

    @property
    def jwt_refresh_buffer_seconds(self) -> int:
        return WORKER_JWT_REFRESH_BUFFER_SECONDS


@dataclass
class WorkerMetrics:
    """Worker runtime metrics for observability."""

    documents_processed: int = 0
    documents_failed: int = 0
    documents_recovered: int = 0
    poll_cycles: int = 0
    auth_refreshes: int = 0
    errors: list = field(default_factory=list)
    start_time: float = field(default_factory=time.time)

    def record_error(self, error: Exception, context: str) -> None:
        self.errors.append(
            {
                "timestamp": time.time(),
                "context": context,
                "error_type": type(error).__name__,
                "error_message": str(error),
            }
        )
        # Keep only last 100 errors
        if len(self.errors) > 100:
            self.errors = self.errors[-100:]


class WorkerError(Exception):
    """Base exception for worker errors."""

    pass


class AuthenticationError(WorkerError):
    """Authentication-related errors."""

    pass


class ConvexError(WorkerError):
    """Convex API errors."""

    def __init__(self, message: str, data: dict | None = None):
        super().__init__(message)
        self.data = data


class StaleWorkerError(ConvexError):
    """Raised when stale worker protection rejects an operation."""

    pass


def _redact_secrets(text: str) -> str:
    """Redact sensitive data from log output."""
    import re

    text = re.sub(r"Bearer\s+[A-Za-z0-9\-_=.]+", "Bearer [REDACTED]", text)
    text = re.sub(r'"password"\s*:\s*"[^"]*"', '"password": "[REDACTED]"', text)
    text = re.sub(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", "[EMAIL]", text)
    return text


def validate_environment() -> None:
    """Validate all required environment variables are set."""
    missing = [var for var in REQUIRED_ENV_VARS if not os.environ.get(var)]
    if missing:
        raise RuntimeError(
            f"Missing required environment variables: {', '.join(missing)}. "
            f"Set all required variables before running the worker."
        )


def resolve_convex_cloud_url() -> str:
    """Resolve the Convex HTTP API URL from an explicit URL or managed site URL."""
    for name in ("CONVEX_URL", "NEXT_PUBLIC_CONVEX_URL", "CONVEX_DEPLOYMENT"):
        value = os.environ.get(name, "").strip()
        if not value:
            continue
        parsed = urlsplit(value)
        if parsed.scheme in {"http", "https"} and parsed.netloc:
            return value.rstrip("/")
        if name != "CONVEX_DEPLOYMENT":
            raise RuntimeError(f"{name} must be an absolute HTTP(S) URL")

    site_url = os.environ["CONVEX_SITE_URL"].strip()
    parsed_site = urlsplit(site_url)
    if parsed_site.scheme not in {"http", "https"} or not parsed_site.hostname:
        raise RuntimeError("CONVEX_SITE_URL must be an absolute HTTP(S) URL")
    if not parsed_site.hostname.endswith(".convex.site"):
        raise RuntimeError(
            "Unable to derive Convex API URL; set CONVEX_URL to the deployment's .convex.cloud URL"
        )

    cloud_host = f"{parsed_site.hostname[:-len('.convex.site')]}.convex.cloud"
    return urlunsplit((parsed_site.scheme, cloud_host, "", "", ""))


def get_config() -> WorkerConfig:
    """Get worker configuration from environment variables."""
    validate_environment()
    convex_url = resolve_convex_cloud_url()
    return WorkerConfig(
        convex_deployment=convex_url,
        convex_site_url=os.environ["CONVEX_SITE_URL"],
        convex_query_url=f"{convex_url}/api/query",
        convex_mutation_url=f"{convex_url}/api/mutation",
        convex_action_url=f"{convex_url}/api/action",
        better_auth_email=os.environ["BETTER_AUTH_WORKER_EMAIL"],
        better_auth_password=os.environ["BETTER_AUTH_WORKER_PASSWORD"],
        project_id=os.environ["CONVEX_PROJECT_ID"],
        target_chunk_chars=TARGET_CHUNK_CHARS,
        max_chunk_byte_size=MAX_CHUNK_BYTE_SIZE,
        poll_interval_seconds=_get_env_int("WORKER_POLL_INTERVAL_SECONDS", WORKER_POLL_INTERVAL_SECONDS),
        max_poll_interval_seconds=_get_env_int("WORKER_MAX_POLL_INTERVAL_SECONDS", WORKER_MAX_POLL_INTERVAL_SECONDS),
        backoff_base_seconds=_get_env_int("WORKER_BACKOFF_BASE_SECONDS", WORKER_BACKOFF_BASE_SECONDS),
        max_backoff_seconds=_get_env_int("WORKER_MAX_BACKOFF_SECONDS", WORKER_MAX_BACKOFF_SECONDS),
        max_retries=_get_env_int("WORKER_MAX_RETRIES", WORKER_MAX_RETRIES),
        abandoned_timeout_minutes=_get_env_int("WORKER_ABANDONED_DOCUMENT_TIMEOUT_MINUTES", WORKER_ABANDONED_DOCUMENT_TIMEOUT_MINUTES),
        jwt_refresh_buffer_seconds=_get_env_int("WORKER_JWT_REFRESH_BUFFER_SECONDS", WORKER_JWT_REFRESH_BUFFER_SECONDS),
        heartbeat_interval_seconds=_get_env_int("WORKER_HEARTBEAT_INTERVAL_SECONDS", WORKER_HEARTBEAT_INTERVAL_SECONDS),
        processing_lease_minutes=_get_env_int("WORKER_PROCESSING_LEASE_MINUTES", WORKER_PROCESSING_LEASE_MINUTES),
        better_auth_base_path=os.environ.get("BETTER_AUTH_BASE_PATH", BETTER_AUTH_BASE_PATH),
    )


def get_utf8_byte_length(text: str) -> int:
    """Return the UTF-8 byte length of a string."""
    return len(text.encode("utf-8"))


def chunk_text(text: str, max_byte_size: int = MAX_CHUNK_BYTE_SIZE) -> list[str]:
    """
    Split extracted text into chunks respecting the 30 KiB UTF-8 byte limit.

    Uses a greedy approach: accumulate characters until adding the next
    character would exceed the byte limit, then start a new chunk.
    """
    if not text:
        return []

    chunks = []
    current_chunk = ""
    current_byte_len = 0

    for char in text:
        char_byte_len = len(char.encode("utf-8"))
        potential_byte_len = current_byte_len + char_byte_len

        if potential_byte_len > max_byte_size and current_chunk:
            chunks.append(current_chunk)
            current_chunk = char
            current_byte_len = char_byte_len
        else:
            current_chunk += char
            current_byte_len = potential_byte_len

    if current_chunk:
        chunks.append(current_chunk)

    # Post-validate and trim if needed (safety)
    validated_chunks = []
    for chunk in chunks:
        if get_utf8_byte_length(chunk) > max_byte_size:
            truncated = ""
            b = 0
            for c in chunk:
                c_byte = len(c.encode("utf-8"))
                if b + c_byte > max_byte_size:
                    break
                truncated += c
                b += c_byte
            if truncated:
                validated_chunks.append(truncated)
        else:
            validated_chunks.append(chunk)

    return validated_chunks


def download_pdf_to_bytes(
    download_url: str,
    max_retries: int = WORKER_MAX_RETRIES,
    backoff_base_seconds: int = WORKER_BACKOFF_BASE_SECONDS,
    max_backoff_seconds: int = WORKER_MAX_BACKOFF_SECONDS,
) -> bytes:
    """Download a document, retrying only transient network and server errors."""
    with httpx.Client(timeout=120.0) as download_client:
        for retry in range(max_retries + 1):
            try:
                resp = download_client.get(download_url, follow_redirects=True)
                resp.raise_for_status()
                return resp.content
            except httpx.HTTPStatusError as error:
                status_code = error.response.status_code
                if status_code not in {408, 429} and status_code < 500:
                    raise
                if retry >= max_retries:
                    raise
            except httpx.RequestError:
                if retry >= max_retries:
                    raise

            wait_time = min(
                max(0, backoff_base_seconds) * (2**retry),
                max(0, max_backoff_seconds),
            )
            time.sleep(wait_time)

    raise WorkerError("Document download exhausted retries without a response")


def extract_text_with_pypdf(pdf_bytes: bytes) -> str:
    """Extract selectable text from PDF bytes using pypdf."""
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(pdf_bytes))

    extracted_parts = []
    for page in reader.pages:
        text = page.extract_text()
        if text:
            extracted_parts.append(text.strip())

    full_text = "\n".join(extracted_parts)
    return full_text if full_text else ""


def extract_text_from_document(document_bytes: bytes, mime_type: str) -> tuple[str, str]:
    """Extract text only from formats with an implemented parser."""
    if mime_type == "application/pdf":
        return extract_text_with_pypdf(document_bytes), "pdf_extract"
    if mime_type == "text/plain":
        text = document_bytes.decode("utf-8-sig")
        if "\x00" in text:
            raise WorkerError("TXT document contains binary data")
        return text.replace("\r\n", "\n").replace("\r", "\n"), "txt_parse"
    if mime_type == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        try:
            with zipfile.ZipFile(io.BytesIO(document_bytes)) as archive:
                document_xml = archive.read("word/document.xml")
        except (KeyError, zipfile.BadZipFile) as error:
            raise WorkerError("DOCX document is not a valid Office Open XML file") from error

        try:
            root = ET.fromstring(document_xml)
        except ET.ParseError as error:
            raise WorkerError("DOCX document body contains invalid XML") from error

        word_namespace = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        paragraphs = []
        for paragraph in root.iter(f"{word_namespace}p"):
            paragraph_text = "".join(
                node.text or ""
                for node in paragraph.iter(f"{word_namespace}t")
            )
            if paragraph_text:
                paragraphs.append(paragraph_text)
        return "\n".join(paragraphs), "docx_parse"
    raise WorkerError(f"Unsupported document MIME type: {mime_type}")


# ─── Authentication ──────────────────────────────────────────────────────


class AuthManager:
    """Manages Better Auth authentication and JWT token lifecycle."""

    def __init__(self, config: WorkerConfig, metrics: WorkerMetrics):
        self.config = config
        self.state = AuthState()
        self.metrics = metrics

    def authenticate(self) -> httpx.Client:
        """
        Perform full authentication flow and return an authenticated client.
        """
        # Step 1: Sign in to establish a session (get session cookie)
        signin_url = f"{self.config.convex_site_url}{self.config.better_auth_base_path}/sign-in/email"

        with httpx.Client() as client:
            resp = client.post(
                signin_url,
                json={
                    "email": self.config.better_auth_email,
                    "password": self.config.better_auth_password,
                },
                timeout=30.0,
            )
            resp.raise_for_status()

            session_cookie = None
            for cookie in resp.headers.get_list("set-cookie"):
                if cookie.startswith("better-auth.session_token="):
                    session_cookie = cookie.split(";")[0]
                    break

            if not session_cookie:
                safe_data = _redact_secrets(json.dumps(resp.json()))
                raise AuthenticationError(
                    f"Better Auth sign-in did not return a session cookie. Response: {safe_data}"
                )

            self.state.session_cookie = session_cookie

        # Step 2: Get Convex-compatible JWT using the session cookie
        token_url = f"{self.config.convex_site_url}{self.config.better_auth_base_path}/convex/token"

        with httpx.Client() as client:
            resp = client.get(
                token_url,
                headers={"Cookie": self.state.session_cookie},
                timeout=30.0,
            )
            resp.raise_for_status()

            data = resp.json()
            convex_jwt = data.get("token")
            if not convex_jwt:
                safe_data = _redact_secrets(json.dumps(data))
                raise AuthenticationError(
                    f"Better Auth /convex/token did not return a JWT in 'token' field. Response: {safe_data}"
                )

            # Parse JWT expiry (if available)
            self.state.jwt = convex_jwt
            self.state.expires_at = self._parse_jwt_expiry(convex_jwt)

        # Create authenticated client for Convex API
        return httpx.Client(
            base_url=self.config.convex_deployment,
            headers={"Authorization": f"Bearer {convex_jwt}"},
            timeout=60.0,
        )

    def _parse_jwt_expiry(self, jwt: str) -> Optional[float]:
        """Parse JWT expiry timestamp from the token payload."""
        try:
            parts = jwt.split(".")
            if len(parts) != 3:
                return None
            payload = parts[1]
            # Add padding if needed
            padding = 4 - len(payload) % 4
            if padding != 4:
                payload += "=" * padding
            decoded = base64.urlsafe_b64decode(payload)
            claims = json.loads(decoded)
            exp = claims.get("exp")
            if exp:
                return float(exp)
        except Exception:
            pass
        return None

    def ensure_valid_auth(self, client: httpx.Client) -> httpx.Client:
        """
        Ensure the client has a valid JWT. Refresh if needed.
        Returns the (potentially new) authenticated client.
        """
        if self.state.is_valid():
            return client

        print("[Auth] JWT expired or missing, re-authenticating...")
        new_client = self.authenticate()
        self.metrics.auth_refreshes += 1
        return new_client


# ─── Convex API Client ───────────────────────────────────────────────────


class ConvexClient:
    """Client for Convex HTTP API with automatic auth management."""

    def __init__(self, config: WorkerConfig, auth_manager: AuthManager, metrics: WorkerMetrics):
        self.config = config
        self.auth_manager = auth_manager
        self.metrics = metrics
        self.client: Optional[httpx.Client] = None

    def _get_client(self) -> httpx.Client:
        """Get or create authenticated client."""
        if self.client is None:
            self.client = self.auth_manager.authenticate()
        else:
            self.client = self.auth_manager.ensure_valid_auth(self.client)
        return self.client

    def _request(
        self, url: str, function_name: str, args: dict, retries: int = 0
    ) -> dict:
        """Make a Convex HTTP API request with retry logic."""
        client = self._get_client()

        body = {"path": function_name, "format": "json", "args": args}

        try:
            resp = client.post(url, json=body, timeout=60.0)
            resp.raise_for_status()
            result = resp.json()

            if result.get("status") == "success":
                return result.get("value", result)

            if result.get("status") == "error":
                error_msg = result.get("errorMessage", "Unknown Convex error")
                error_data = result.get("errorData")

                # Check for stale worker error
                if "Stale worker detected" in error_msg or "stale processing attempt" in error_msg:
                    raise StaleWorkerError(f"Convex function {function_name} failed: {error_msg}", error_data)

                raise ConvexError(f"Convex function {function_name} failed: {error_msg}", error_data)

            raise RuntimeError(f"Unexpected Convex response format: {result}")

        except (httpx.RequestError, httpx.HTTPStatusError) as e:
            if isinstance(e, httpx.HTTPStatusError):
                status_code = e.response.status_code
                if status_code not in {408, 429} and status_code < 500:
                    raise WorkerError(
                        f"Convex API call rejected {function_name} with HTTP {status_code}"
                    ) from e

            if retries < self.config.max_retries:
                wait_time = min(
                    self.config.backoff_base_seconds * (2**retries),
                    self.config.max_backoff_seconds,
                )
                print(f"[Retry] {function_name} failed (attempt {retries + 1}/{self.config.max_retries}), "
                      f"waiting {wait_time}s: {e}")
                time.sleep(wait_time)
                # Force re-auth on next attempt
                self.client = None
                return self._request(url, function_name, args, retries + 1)
            raise WorkerError(f"Convex API call failed after {self.config.max_retries} retries: {e}")

    def query(self, function_name: str, args: dict) -> dict:
        """Call a Convex query function."""
        return self._request(self.config.convex_query_url, function_name, args)

    def mutation(self, function_name: str, args: dict) -> dict:
        """Call a Convex mutation function."""
        return self._request(self.config.convex_mutation_url, function_name, args)

    def action(self, function_name: str, args: dict) -> dict:
        """Call a Convex action function."""
        return self._request(self.config.convex_action_url, function_name, args)


# ─── Document Processing ─────────────────────────────────────────────────


class HeartbeatManager:
    """Manages processing lease heartbeat for a document."""

    def __init__(self, convex: ConvexClient, config: WorkerConfig, document_id: str, processing_attempt: int):
        self.convex = convex
        self.config = config
        self.document_id = document_id
        self.processing_attempt = processing_attempt
        self.running = False
        self.thread: Optional[threading.Thread] = None
        self.last_heartbeat_success = False
        self.first_heartbeat_attempted = threading.Event()

    def start(self) -> None:
        """Start the heartbeat background thread."""
        self.running = True
        self.thread = threading.Thread(target=self._heartbeat_loop, daemon=True)
        self.thread.start()
        print(f"  [Heartbeat] Started for document {self.document_id} (attempt {self.processing_attempt})")

    def stop(self) -> None:
        """Stop the heartbeat background thread."""
        self.running = False
        if self.thread and self.thread.is_alive():
            self.thread.join(timeout=5.0)
        print(f"  [Heartbeat] Stopped for document {self.document_id}")

    def _heartbeat_loop(self) -> None:
        """Background loop to renew processing lease."""
        interval = self.config.heartbeat_interval_seconds
        while self.running:
            try:
                self.convex.mutation(
                    "renewProcessingLease",
                    {
                        "documentId": self.document_id,
                        "processingAttempt": self.processing_attempt,
                    },
                )
                self.last_heartbeat_success = True
                print(f"  [Heartbeat] Lease renewed for document {self.document_id}")
            except StaleWorkerError as e:
                print(f"  [Heartbeat] Stale worker detected, stopping: {e}")
                self.last_heartbeat_success = False
                self.running = False
            except Exception as e:
                print(f"  [Heartbeat] Renewal failed: {type(e).__name__}: {e}")
                self.last_heartbeat_success = False
                # Don't stop on transient errors, keep trying
            finally:
                self.first_heartbeat_attempted.set()
            if self.running:
                time.sleep(interval)

    def is_healthy(self) -> bool:
        """Check if heartbeat is running and last renewal succeeded."""
        return self.running and (
            not self.first_heartbeat_attempted.is_set()
            or self.last_heartbeat_success
        )


class DocumentProcessor:
    """Handles the document processing pipeline for a single document."""

    def __init__(self, convex: ConvexClient, config: WorkerConfig, metrics: WorkerMetrics):
        self.convex = convex
        self.config = config
        self.metrics = metrics
        self._heartbeat_manager: Optional[HeartbeatManager] = None

    def process_document(self, document_id: str) -> bool:
        """
        Process a single document through the full pipeline.
        Returns True on success, False on failure.
        """
        processing_attempt = None

        try:
            # Step 1: Claim the document for processing
            print(f"  [Processing] Claiming document {document_id}...")
            claim_result = self.convex.mutation(
                "claimDocumentForProcessing", {"documentId": document_id}
            )
            processing_attempt = claim_result["processingAttempt"]
            print(f"  [Processing] Document claimed. Attempt #{processing_attempt}")

            # Start heartbeat
            self._heartbeat_manager = HeartbeatManager(
                self.convex, self.config, document_id, processing_attempt
            )
            self._heartbeat_manager.start()

            try:
                # Step 2: Get storage/download URL
                print(f"  [Processing] Getting download URL...")
                download_result = self.convex.query(
                    "getDownloadUrl", {"documentId": document_id}
                )
                download_url = download_result["downloadUrl"]
                document = download_result["document"]
                print(f"  [Processing] Download URL obtained (document version: {document.get('version', 'unknown')})")

                # Step 3: Download the source document
                print(f"  [Processing] Downloading source document...")
                pdf_bytes = download_pdf_to_bytes(
                    download_url,
                    max_retries=self.config.max_retries,
                    backoff_base_seconds=self.config.backoff_base_seconds,
                    max_backoff_seconds=self.config.max_backoff_seconds,
                )
                pdf_size = len(pdf_bytes)
                print(f"  [Processing] Downloaded {pdf_size} bytes")

                # Step 4: Select the parser from the persisted MIME type
                mime_type = document.get("mimeType", "")
                if not mime_type and pdf_bytes.startswith(b"%PDF-"):
                    mime_type = "application/pdf"
                extracted_text, extraction_method = extract_text_from_document(
                    pdf_bytes,
                    mime_type,
                )
                text_len = len(extracted_text)
                print(f"  [Processing] Extracted {text_len} characters")

                if not extracted_text.strip():
                    print("  [Processing] WARNING: No selectable text found (scanned PDF?)")
                    raise WorkerError(
                        "No selectable text extracted; OCR is not available for this document"
                    )

                # Step 5: Chunk the text
                print(f"  [Processing] Chunking text...")
                chunks = chunk_text(extracted_text, self.config.max_chunk_byte_size)
                print(f"  [Processing] Text split into {len(chunks)} chunks")

                # Step 6: Set total chunks
                print(f"  [Processing] Setting total chunks: {len(chunks)}...")
                self.convex.mutation(
                    "setDocumentTotalChunks",
                    {"documentId": document_id, "totalChunks": len(chunks)},
                )

                # Step 7: Persist chunks
                print(f"  [Processing] Persisting {len(chunks)} chunks...")
                for i, chunk in enumerate(chunks):
                    # Check heartbeat health before each chunk write
                    if self._heartbeat_manager and not self._heartbeat_manager.is_healthy():
                        raise WorkerError("Heartbeat failed, stopping processing")

                    chunk_result = self.convex.mutation(
                        "storeDocumentTextChunk",
                        {
                            "documentId": document_id,
                            "chunkIndex": i,
                            "text": chunk,
                            "extractionMethod": extraction_method,
                            "processingAttempt": processing_attempt,
                        },
                    )
                    print(f"  [Processing] Chunk {i}: {chunk_result.get('success', False)}")

                # Step 8: Mark processing completed
                print(f"  [Processing] Marking document completed...")
                complete_result = self.convex.mutation(
                    "markDocumentProcessingCompleted",
                    {"documentId": document_id, "processingAttempt": processing_attempt},
                )
                print(f"  [Processing] Document marked completed: {complete_result.get('success', False)}")

                self.metrics.documents_processed += 1
                return True

            finally:
                # Always stop heartbeat
                if self._heartbeat_manager:
                    self._heartbeat_manager.stop()
                    self._heartbeat_manager = None

        except StaleWorkerError as e:
            print(f"  [Processing] Stale worker detected, aborting: {e}")
            self.metrics.record_error(e, f"stale_worker:{document_id}")
            return False

        except WorkerError as e:
            print(f"  [Processing] Worker error: {e}")
            self.metrics.record_error(e, f"worker_error:{document_id}")
            self._mark_failed(document_id, processing_attempt, str(e))
            self.metrics.documents_failed += 1
            return False

        except ConvexError as e:
            print(f"  [Processing] Convex error: {e}")
            self.metrics.record_error(e, f"convex_error:{document_id}")
            self._mark_failed(document_id, processing_attempt, str(e))
            self.metrics.documents_failed += 1
            return False

        except Exception as e:
            print(f"  [Processing] Unexpected error: {type(e).__name__}: {e}")
            self.metrics.record_error(e, f"unexpected:{document_id}")
            self._mark_failed(document_id, processing_attempt, str(e))
            self.metrics.documents_failed += 1
            return False

    def _mark_failed(self, document_id: str, processing_attempt: Optional[int], error: str) -> None:
        """Mark document as failed if we have a valid processing attempt."""
        if processing_attempt is not None:
            try:
                self.convex.mutation(
                    "markDocumentProcessingFailed",
                    {
                        "documentId": document_id,
                        "errorMessage": error,
                        "processingAttempt": processing_attempt,
                    },
                )
                print(f"  [Processing] Document marked as failed")
            except Exception as fail_err:
                print(f"  [Processing] Failed to mark document as failed: {fail_err}")


# ─── Abandoned Document Recovery ────────────────────────────────────────


class DocumentRecovery:
    """Handles recovery of abandoned documents stuck in 'processing' state."""

    def __init__(self, convex: ConvexClient, config: WorkerConfig, metrics: WorkerMetrics):
        self.convex = convex
        self.config = config
        self.metrics = metrics

    def recover_abandoned_documents(self) -> int:
        """
        Find and recover documents abandoned in 'processing' state.
        A document is considered abandoned if it has been in 'processing'
        for longer than the configured timeout without completion.

        Recovery works by:
        1. Finding documents with processingStatus == "processing" and updatedAt < timeout
        2. For each abandoned document, claim it again (which increments processingAttempt)
        3. The original worker's processingAttempt is now stale and its writes will be rejected

        Returns the number of documents recovered.
        """
        recovered = 0
        try:
            print(f"  [Recovery] Checking for abandoned documents (timeout: {self.config.abandoned_timeout_minutes} min)...")

            # Query for abandoned documents
            abandoned = self.convex.query(
                "getAbandonedDocuments",
                {
                    "projectId": self.config.project_id,
                    "timeoutMinutes": self.config.abandoned_timeout_minutes,
                }
            )

            if not abandoned or len(abandoned) == 0:
                print(f"  [Recovery] No abandoned documents found")
                return 0

            print(f"  [Recovery] Found {len(abandoned)} abandoned document(s)")

            for doc in abandoned:
                document_id = doc["_id"]
                old_attempt = doc.get("processingAttempt", 0)
                print(f"  [Recovery] Reclaiming document {document_id} (was attempt #{old_attempt})")

                try:
                    # Claim the document again - this increments processingAttempt
                    # The old worker's attempt is now stale and its writes will be rejected
                    claim_result = self.convex.mutation(
                        "claimDocumentForProcessing", {"documentId": document_id}
                    )
                    new_attempt = claim_result["processingAttempt"]
                    print(f"  [Recovery] Document {document_id} reclaimed as attempt #{new_attempt} (was #{old_attempt})")

                    # Mark as recovered for metrics
                    recovered += 1

                except StaleWorkerError:
                    # Another worker already reclaimed this document
                    print(f"  [Recovery] Document {document_id} already reclaimed by another worker")
                except Exception as e:
                    print(f"  [Recovery] Failed to reclaim {document_id}: {e}")
                    self.metrics.record_error(e, f"recovery_reclaim:{document_id}")

            return recovered

        except Exception as e:
            self.metrics.record_error(e, "recovery_check")
            return 0


# ─── Main Worker ─────────────────────────────────────────────────────────


class DocumentWorker:
    """Main persistent document processing worker."""

    def __init__(self, config: WorkerConfig):
        self.config = config
        self.metrics = WorkerMetrics()
        self.auth_manager = AuthManager(config, self.metrics)
        self.convex = ConvexClient(config, self.auth_manager, self.metrics)
        self.processor = DocumentProcessor(self.convex, config, self.metrics)
        self.recovery = DocumentRecovery(self.convex, config, self.metrics)
        self.running = False
        self.shutdown_requested = False
        self.current_backoff = config.backoff_base_seconds

    def run(self) -> None:
        """Main worker loop."""
        print("=" * 72)
        print("Task 2F — Persistent Document Processing Worker")
        print("=" * 72)
        print(f"Project: {self.config.project_id}")
        print(f"Poll interval: {self.config.poll_interval_seconds}s (max: {self.config.max_poll_interval_seconds}s)")
        print(f"Backoff: base={self.config.backoff_base_seconds}s, max={self.config.max_backoff_seconds}s")
        print(f"Max retries: {self.config.max_retries}")
        print(f"Abandoned timeout: {self.config.abandoned_timeout_minutes} min")
        print("=" * 72)

        self.running = True

        # Initial authentication
        try:
            self.convex._get_client()
            print("[Worker] Initial authentication successful")
        except Exception as e:
            print(f"[Worker] Initial authentication failed: {e}")
            sys.exit(1)

        # Main polling loop
        while self.running and not self.shutdown_requested:
            try:
                self.metrics.poll_cycles += 1
                self._poll_cycle()

                # Reset backoff on successful cycle
                self.current_backoff = self.config.backoff_base_seconds

            except Exception as e:
                print(f"[Worker] Poll cycle error: {type(e).__name__}: {e}")
                self.metrics.record_error(e, "poll_cycle")

                # Exponential backoff on errors
                wait_time = min(self.current_backoff, self.config.max_backoff_seconds)
                print(f"[Worker] Backing off for {wait_time}s...")
                self._sleep_with_shutdown_check(wait_time)
                self.current_backoff = min(self.current_backoff * 2, self.config.max_backoff_seconds)

            # Normal poll interval
            if not self.shutdown_requested:
                self._sleep_with_shutdown_check(self.config.poll_interval_seconds)

        # Cleanup
        self._shutdown()

    def _poll_cycle(self) -> None:
        """Execute one polling cycle."""
        cycle_start = time.time()

        # Check for abandoned documents periodically (every 10 cycles)
        if self.metrics.poll_cycles % 10 == 1:
            recovered = self.recovery.recover_abandoned_documents()
            if recovered > 0:
                self.metrics.documents_recovered += recovered
                print(f"[Worker] Recovered {recovered} abandoned document(s)")

        # Get next pending document
        print(f"\n[Poll #{self.metrics.poll_cycles}] Checking for pending documents...")
        next_doc = self.convex.query(
            "getNextPendingDocument", {"projectId": self.config.project_id}
        )

        if not next_doc:
            print("  No pending documents found")
            return

        document_id = next_doc["_id"]
        file_name = next_doc.get("fileName", "unknown")
        file_size = next_doc.get("fileSize", "unknown")
        print(f"  Found pending document: {document_id} ({file_name}, {file_size} bytes)")

        # Process the document
        success = self.processor.process_document(document_id)

        cycle_duration = time.time() - cycle_start
        print(f"  Cycle completed in {cycle_duration:.1f}s (success={success})")

    def _sleep_with_shutdown_check(self, seconds: float) -> None:
        """Sleep in small increments to check for shutdown signal."""
        interval = 1.0
        elapsed = 0.0
        while elapsed < seconds and not self.shutdown_requested:
            time.sleep(min(interval, seconds - elapsed))
            elapsed += interval

    def _shutdown(self) -> None:
        """Graceful shutdown."""
        print("\n" + "=" * 72)
        print("WORKER SHUTDOWN")
        print("=" * 72)
        print(f"Runtime: {time.time() - self.metrics.start_time:.1f}s")
        print(f"Poll cycles: {self.metrics.poll_cycles}")
        print(f"Documents processed: {self.metrics.documents_processed}")
        print(f"Documents failed: {self.metrics.documents_failed}")
        print(f"Documents recovered: {self.metrics.documents_recovered}")
        print(f"Auth refreshes: {self.metrics.auth_refreshes}")
        print(f"Errors recorded: {len(self.metrics.errors)}")
        print("=" * 72)
        self.running = False

    def request_shutdown(self, signum=None, frame=None) -> None:
        """Signal handler for graceful shutdown."""
        print(f"\n[Worker] Shutdown signal received ({signum}), finishing current cycle...")
        self.shutdown_requested = True


def main():
    """Entry point for the persistent worker."""
    config = get_config()

    worker = DocumentWorker(config)

    # Register signal handlers
    signal.signal(signal.SIGTERM, worker.request_shutdown)
    signal.signal(signal.SIGINT, worker.request_shutdown)

    # Run the worker
    worker.run()


if __name__ == "__main__":
    main()
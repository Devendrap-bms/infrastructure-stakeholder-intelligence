"""
Task 12 — Document Extraction POC (Single PDF)

Minimal end-to-end proof of processing ONE uploaded PDF document through
the full Convex + Python worker pipeline.

Workflow (sequential, one-shot):
  1. Authenticate via Better Auth email/password → obtain JWT
  2. Call getNextPendingDocument (Convex HTTP API, Bearer auth)
  3. Call claimDocumentForProcessing (Convex HTTP API, Bearer auth)
  4. Call getDownloadUrl (Convex HTTP API, Bearer auth) → temporary download URL
  5. Download PDF via HTTP GET at the download URL
  6. Extract selectable text using pypdf (already installed dependency)
  7. Split extracted text into chunks respecting 30 KiB UTF-8 byte limit
  8. Persist each chunk via storeDocumentTextChunk (Convex HTTP API, Bearer auth)
  9. Call markDocumentProcessingCompleted (Convex HTTP API, Bearer auth)

Constraints (all respected):
  - Process one document only
  - No continuous polling
  - No OCR
  - No DOC/DOCX support yet
  - No new packages (pypdf already in requirements.txt)
  - No frontend modifications
  - No PAIMANA
  - Preserve existing uncommitted changes
  - Do not expose authentication secrets or document URLs in logs
"""

import base64
import json
import os
import sys
import time
from pathlib import Path

import httpx  # Already available in the environment


# ─── Configuration ─────────────────────────────────────────────────────────

# Required environment variables - no hardcoded defaults allowed
REQUIRED_ENV_VARS = [
    "CONVEX_DEPLOYMENT",
    "CONVEX_SITE_URL",
    "BETTER_AUTH_WORKER_EMAIL",
    "BETTER_AUTH_WORKER_PASSWORD",
    "CONVEX_PROJECT_ID",
]

def validate_environment() -> None:
    """Validate all required environment variables are set at startup."""
    missing = [var for var in REQUIRED_ENV_VARS if not os.environ.get(var)]
    if missing:
        raise RuntimeError(
            f"Missing required environment variables: {', '.join(missing)}. "
            f"Set all required variables before running the worker."
        )


def get_config():
    """Get configuration from environment variables (lazy evaluation for testing)."""
    validate_environment()
    return {
        "CONVEX_DEPLOYMENT": os.environ["CONVEX_DEPLOYMENT"],
        "CONVEX_SITE_URL": os.environ["CONVEX_SITE_URL"],
        "CONVEX_QUERY_URL": f"{os.environ['CONVEX_DEPLOYMENT']}/api/query",
        "CONVEX_MUTATION_URL": f"{os.environ['CONVEX_DEPLOYMENT']}/api/mutation",
        "CONVEX_ACTION_URL": f"{os.environ['CONVEX_DEPLOYMENT']}/api/action",
        "BETTER_AUTH_EMAIL": os.environ["BETTER_AUTH_WORKER_EMAIL"],
        "BETTER_AUTH_PASSWORD": os.environ["BETTER_AUTH_WORKER_PASSWORD"],
        "PROJECT_ID": os.environ["CONVEX_PROJECT_ID"],
        "DOCUMENT_ID": os.environ.get("TASK12_DOCUMENT_ID", ""),
        "TARGET_CHUNK_CHARS": 10_000,
        "MAX_CHUNK_BYTE_SIZE": 30 * 1024,  # 30 KiB
        "BETTER_AUTH_BASE_PATH": os.environ.get("BETTER_AUTH_BASE_PATH", "/api/auth"),
    }

# Module-level constants (for non-runtime use like type hints)
TARGET_CHUNK_CHARS = 10_000
MAX_CHUNK_BYTE_SIZE = 30 * 1024  # 30 KiB


# ─── Authentication helpers ────────────────────────────────────────────────

def _redact_secrets(text: str) -> str:
    """Redact sensitive data from log output."""
    import re
    # Redact JWT tokens (Bearer tokens)
    text = re.sub(r'Bearer\s+[A-Za-z0-9\-_=.]+', 'Bearer [REDACTED]', text)
    # Redact passwords in JSON-like structures
    text = re.sub(r'"password"\s*:\s*"[^"]*"', '"password": "[REDACTED]"', text)
    # Redact email in URLs
    text = re.sub(r'[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}', '[EMAIL]', text)
    return text


def better_auth_login_session() -> httpx.Client:
    """
    Authenticate via Better Auth email/password flow and obtain a Convex-compatible JWT.

    Correct flow for @convex-dev/better-auth (v0.13.1):
    1. POST {CONVEX_SITE_URL}/api/auth/sign-in/email with email/password to establish a session
       (returns session token in response + sets session cookie)
    2. GET {CONVEX_SITE_URL}/api/auth/convex/token with session cookie to obtain Convex-compatible JWT
       (RS256-signed, issuer=CONVEX_SITE_URL, audience=convex)

    The JWT from step 2 is the only token accepted by Convex HTTP API Bearer auth.

    Note: Better Auth endpoints use CONVEX_SITE_URL (e.g., https://xxx.convex.site),
    while Convex function API calls use CONVEX_DEPLOYMENT (e.g., https://xxx.convex.cloud).
    """
    config = get_config()

    # Step 1: Sign in to establish a session (get session cookie)
    # Better Auth endpoints use CONVEX_SITE_URL, not CONVEX_DEPLOYMENT
    signin_url = f"{config['CONVEX_SITE_URL']}{config['BETTER_AUTH_BASE_PATH']}/sign-in/email"

    with httpx.Client() as client:
        # Never log credentials
        resp = client.post(
            signin_url,
            json={"email": config["BETTER_AUTH_EMAIL"], "password": config["BETTER_AUTH_PASSWORD"]},
            timeout=30.0,
        )
        resp.raise_for_status()

        # Extract session cookie from response
        session_cookie = None
        for cookie in resp.headers.get_list("set-cookie"):
            if cookie.startswith("better-auth.session_token="):
                session_cookie = cookie.split(";")[0]
                break

        if not session_cookie:
            safe_data = _redact_secrets(json.dumps(resp.json()))
            raise RuntimeError(
                f"Better Auth sign-in did not return a session cookie. "
                f"Response: {safe_data}"
            )

    # Step 2: Get Convex-compatible JWT using the session cookie
    # Better Auth endpoints use CONVEX_SITE_URL, not CONVEX_DEPLOYMENT
    token_url = f"{config['CONVEX_SITE_URL']}{config['BETTER_AUTH_BASE_PATH']}/convex/token"

    with httpx.Client() as client:
        resp = client.get(
            token_url,
            headers={"Cookie": session_cookie},
            timeout=30.0,
        )
        resp.raise_for_status()

        data = resp.json()
        convex_jwt = data.get("token")
        if not convex_jwt:
            safe_data = _redact_secrets(json.dumps(data))
            raise RuntimeError(
                f"Better Auth /convex/token did not return a JWT in 'token' field. "
                f"Response: {safe_data}"
            )

        # Create a client that sends Bearer auth for all Convex calls
        # Convex function API uses CONVEX_DEPLOYMENT (convex.cloud)
        auth_client = httpx.Client(
            base_url=config["CONVEX_DEPLOYMENT"],
            headers={"Authorization": f"Bearer {convex_jwt}"},
            timeout=60.0,
        )

        return auth_client


# ─── Convex HTTP API helpers ───────────────────────────────────────────────

class ConvexError(Exception):
    """Convex function error with optional data."""
    def __init__(self, message: str, data: dict | None = None):
        super().__init__(message)
        self.data = data


def _convex_request(
    client: httpx.Client,
    url: str,
    function_name: str,
    args: dict,
) -> dict:
    """
    Make a Convex HTTP API request with Bearer token auth.

    Request format (per Convex HTTP API public contract):
    {
        "path": "functionName",
        "format": "json",
        "args": { ...named arguments... }
    }

    Response format:
    {
        "status": "success" | "error",
        "value": <result> (on success),
        "errorMessage": <string> (on error),
        "errorData": <data> (on error, optional)
    }
    """
    # Convex public HTTP API uses "json" format with named args object
    body = {
        "path": function_name,
        "format": "json",
        "args": args,
    }

    resp = client.post(url, json=body, timeout=60.0)
    resp.raise_for_status()
    result = resp.json()

    if result.get("status") == "success":
        return result.get("value", result)

    if result.get("status") == "error":
        error_msg = result.get("errorMessage", "Unknown Convex error")
        error_data = result.get("errorData")
        raise ConvexError(f"Convex function {function_name} failed: {error_msg}", error_data)

    raise RuntimeError(f"Unexpected Convex response format: {result}")


def convex_query(client: httpx.Client, query_name: str, args: dict, config: dict | None = None) -> dict:
    """Call a Convex query function via HTTP API."""
    if config is None:
        config = get_config()
    return _convex_request(client, config["CONVEX_QUERY_URL"], query_name, args)


def convex_mutation(client: httpx.Client, mutation_name: str, args: dict, config: dict | None = None) -> dict:
    """Call a Convex mutation function via HTTP API."""
    if config is None:
        config = get_config()
    return _convex_request(client, config["CONVEX_MUTATION_URL"], mutation_name, args)


def convex_action(client: httpx.Client, action_name: str, args: dict, config: dict | None = None) -> dict:
    """Call a Convex action function via HTTP API."""
    if config is None:
        config = get_config()
    return _convex_request(client, config["CONVEX_ACTION_URL"], action_name, args)


# ─── Text chunking ─────────────────────────────────────────────────────────

def get_utf8_byte_length(text: str) -> int:
    """Return the UTF-8 byte length of a string (matches Buffer.byteLength behavior)."""
    return len(text.encode("utf-8"))


def chunk_text(text: str, max_byte_size: int = MAX_CHUNK_BYTE_SIZE) -> list[str]:
    """
    Split extracted text into chunks respecting the 30 KiB UTF-8 byte limit.

    Uses a greedy approach: accumulate characters until adding the next
    character would exceed the byte limit, then start a new chunk.

    Returns a list of text chunks (strings).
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
            # Flush the current chunk and start a new one
            chunks.append(current_chunk)
            current_chunk = char
            current_byte_len = char_byte_len
        else:
            current_chunk += char
            current_byte_len = potential_byte_len

    # Don't forget the last chunk
    if current_chunk:
        chunks.append(current_chunk)

    # Post-validate all chunks and trim if needed (safety)
    validated_chunks = []
    for chunk in chunks:
        if get_utf8_byte_length(chunk) > max_byte_size:
            # Truncate to fit — this shouldn't happen with reasonable text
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
            # If even a single char exceeds, skip (shouldn't happen for normal text)
        else:
            validated_chunks.append(chunk)

    return validated_chunks


# ─── PDF download + text extraction ────────────────────────────────────────

def download_pdf_to_bytes(download_url: str) -> bytes:
    """
    Download the PDF document from the Convex storage download URL.

    The URL is temporary (expires after deployment-determined period),
    so we must fetch it fresh in this access session.
    """
    import httpx

    download_client = httpx.Client(timeout=120.0)

    resp = download_client.get(download_url, follow_redirects=True)
    resp.raise_for_status()

    return resp.content


def extract_text_with_pypdf(pdf_bytes: bytes) -> str:
    """
    Extract selectable text from PDF bytes using pypdf.

    pypdf is the already-declared dependency (pypdf==7.2.0 in requirements.txt).
    Returns empty string for scanned PDFs (pypdf.extract_text() returns None).
    """
    from pypdf import PdfReader

    reader = PdfReader(file_stream=__import__("io").BytesIO(pdf_bytes))

    extracted_parts = []
    for page in reader.pages:
        text = page.extract_text()
        if text:
            extracted_parts.append(text.strip())

    full_text = "\n".join(extracted_parts)
    return full_text if full_text else ""


# ─── Main POC workflow ───────────────────────────────────────────────────

def main():
    print("=" * 72)
    print("Task 12 — Document Extraction POC (Single PDF)")
    print("=" * 72)

    config = get_config()

    step = 0

    try:
        # ── Step 1: Authenticate via Better Auth ─────────────────────────
        step = 1
        print("\n[Step 1] Authenticating via Better Auth email/password flow...")
        auth_client = better_auth_login_session()
        # Better Auth JWT is now baked into auth_client headers
        # Verify we can reach the Convex deployment
        health_resp = auth_client.get(f"{config['CONVEX_DEPLOYMENT']}/health")
        print(f"  Deployment reachable: {health_resp.status_code}")

        # ── Step 2: Get first pending document ──────────────────────────
        step = 2
        print(f"\n[Step 2] Fetching next pending document for project {config['PROJECT_ID']}...")
        next_doc = convex_query(auth_client, "getNextPendingDocument", {"projectId": config["PROJECT_ID"]})
        if not next_doc:
            print("  No pending documents found — nothing to process.")
            print("  (This is expected if all documents are already claimed/completed.)")
            return

        document_id = next_doc["_id"]
        print(f"  Found pending document: {document_id}")
        print(f"  File name: {next_doc.get('fileName', 'unknown')}")
        print(f"  File size: {next_doc.get('fileSize', 'unknown')} bytes")

        # ── Step 3: Claim the document for processing ───────────────────
        step = 3
        print(f"\n[Step 3] Claiming document for processing...")
        claim_result = convex_mutation(
            auth_client, "claimDocumentForProcessing", {"documentId": document_id}
        )
        processing_attempt = claim_result["processingAttempt"]
        print(f"  Document claimed. Attempt #{processing_attempt}")
        print(f"  Status: {claim_result.get('status', 'processing')}")

        # ── Step 4: Get storage/download URL ────────────────────────────
        step = 4
        print(f"\n[Step 4] Getting storage download URL...")
        download_result = convex_query(
            auth_client, "getDownloadUrl", {"documentId": document_id}, config
        )
        download_url = download_result["downloadUrl"]
        document = download_result["document"]
        print(f"  Download URL obtained (temporary, expires deployment-determined period)")
        print(f"  Document version: {document.get('version', 'unknown')}")
        print(f"  Current processingAttempt: {document.get('processingAttempt', 'unknown')}")

        # ── Step 5: Download the PDF ────────────────────────────────────
        step = 5
        print(f"\n[Step 5] Downloading PDF from Convex storage...")
        pdf_bytes = download_pdf_to_bytes(download_url)
        pdf_size = len(pdf_bytes)
        print(f"  Downloaded {pdf_size} bytes of PDF data")

        # ── Step 6: Extract text via pypdf ──────────────────────────────
        step = 6
        print(f"\n[Step 6] Extracting text via pypdf...")
        extracted_text = extract_text_with_pypdf(pdf_bytes)
        text_len = len(extracted_text)
        print(f"  Extracted {text_len} characters of selectable text")

        if not extracted_text.strip():
            print("  WARNING: No selectable text found (scanned PDF? pypdf.extract_text() returns None).")
            print("  This is expected for scanned/image-only PDFs — no OCR will be performed.")
            # Still proceed with empty chunk persistence for the POC
            extracted_text = ""

        # ── Step 7: Chunk the text ──────────────────────────────────────
        step = 7
        print(f"\n[Step 7] Chunking extracted text ({TARGET_CHUNK_CHARS} char target, "
              f"{MAX_CHUNK_BYTE_SIZE} byte max UTF-8)...")
        chunks = chunk_text(extracted_text, MAX_CHUNK_BYTE_SIZE)
        print(f"  Text split into {len(chunks)} chunks")
        for i, chunk in enumerate(chunks):
            cbytes = len(chunk.encode("utf-8"))
            print(f"    Chunk {i}: {len(chunk)} chars, {cbytes} bytes UTF-8")

        if not chunks:
            print("  No chunks generated (empty text).")
            # Create one empty chunk so the pipeline has something to work with
            chunks = [""]

        # ── Step 7.5: Set total chunks ──────────────────────────────────
        print(f"\n[Step 7.5] Setting total chunks count: {len(chunks)}...")
        total_chunks_result = convex_mutation(
            auth_client,
            "setDocumentTotalChunks",
            {
                "documentId": document_id,
                "totalChunks": len(chunks),
            },
        )
        print(f"  Total chunks set: {total_chunks_result.get('success', False)}")

        # ── Step 8: Persist chunks via Convex ────────────────────────────
        step = 8
        print(f"\n[Step 8] Persisting chunks via storeDocumentTextChunk...")
        for i, chunk_text_val in enumerate(chunks):
            chunk_result = convex_mutation(
                auth_client,
                "storeDocumentTextChunk",
                {
                    "documentId": document_id,
                    "chunkIndex": i,
                    "text": chunk_text_val,
                    "extractionMethod": "pdf_extract",
                    "processingAttempt": processing_attempt,
                },
            )
            print(f"  Chunk {i}: {chunk_result.get('success', False)} "
                  f"(chunkId={chunk_result.get('chunkId', 'N/A')})")

        # ── Step 9: Mark processing completed ───────────────────────────
        step = 9
        print(f"\n[Step 9] Marking document processing completed...")
        complete_result = convex_mutation(
            auth_client,
            "markDocumentProcessingCompleted",
            {
                "documentId": document_id,
                "processingAttempt": processing_attempt,
            },
        )
        print(f"  Document marked completed: {complete_result.get('success', False)}")
        print(f"  Final status: {complete_result.get('status', 'unknown')}")

        # ── Success summary ─────────────────────────────────────────────
        print("\n" + "=" * 72)
        print("TASK 12 POC COMPLETE")
        print("=" * 72)
        print(f"  Document: {document_id}")
        print(f"  Chunks persisted: {len(chunks)}")
        print(f"  Extraction method: pdf_extract")
        print(f"  Processing attempt: {processing_attempt}")
        print(f"  Steps executed: {step}/9")
        print("=" * 72)

    except Exception as e:
        print(f"\n❌ TASK 12 POC FAILED at step {step}")
        print(f"   Error type: {type(e).__name__}")
        print(f"   Error: {e}")

        # If we successfully claimed the document, mark it as failed
        if 'auth_client' in locals() and 'document_id' in locals() and 'processing_attempt' in locals() and step >= 3:
            try:
                print(f"   Marking document {document_id} as failed on Convex...")
                convex_mutation(
                    auth_client,
                    "markDocumentProcessingFailed",
                    {
                        "documentId": document_id,
                        "errorMessage": str(e),
                        "processingAttempt": processing_attempt,
                    },
                )
                print("   Document successfully marked as failed.")
            except Exception as fail_err:
                print(f"   Failed to mark document as failed: {fail_err}")

        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
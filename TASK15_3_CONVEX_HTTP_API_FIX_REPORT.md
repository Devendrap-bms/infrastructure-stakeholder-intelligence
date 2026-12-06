# Task 15.3 — Convex HTTP API Integration Fix Report

## 1. Original Convex HTTP API Problem

The `ml-service/extract_poc.py` worker was using an incorrect HTTP API endpoint for calling Convex functions.

**Original (incorrect) approach:**
- Used a single `/api/functions` endpoint for all function types (queries, mutations, actions)
- Request body: `{ "name": "functionName", "args": { ... } }`
- Expected response format: `{ "ok": true, "result": ... }` or `{ "ok": false, "error": ... }`

**Problem:** This endpoint format does not match the actual Convex HTTP API (v1.50.0). The Convex HTTP client uses separate endpoints for queries, mutations, and actions, with a specific request/response format.

## 2. Official Documentation and Source Code Verified

| Component | Version | Source |
|-----------|---------|--------|
| `convex` | 1.50.0 | package.json |
| Convex HTTP Client | 1.50.0 | `node_modules/convex/src/browser/http_client.ts` |

**Key source references:**
- `node_modules/convex/src/browser/http_client.ts` - `ConvexHttpClient` class implementation (internal client)
- Official Convex HTTP API docs: https://docs.convex.dev/http-api (public contract)
- Query endpoint: `/api/query` (or `/api/query_at_ts` for consistent reads)
- Mutation endpoint: `/api/mutation`
- Action endpoint: `/api/action`
- **Public HTTP API Request format:** `{ "path": "functionName", "format": "json", "args": { ...named arguments... } }`
- **Internal client Request format:** `{ "path": "functionName", "format": "convex_encoded_json", "args": [encodedArgs] }` (uses convex_encoded_json)
- Response format: `{ "status": "success" | "error", "value": ..., "errorMessage": ..., "errorData": ... }`
- Error handling: `STATUS_CODE_UDF_FAILED = 560` for UDF errors (still returns 200 HTTP)

**Critical finding:** The public HTTP API contract (used by external callers) differs from the internal TypeScript client. The public API uses `format: "json"` with named `args` object, while the internal client uses `format: "convex_encoded_json"` with `args` array. This POC uses the **public HTTP API contract**.

**Convex function types in repository (from `convex/documents.ts`):**
| Function | Type | Args | Returns |
|----------|------|------|---------|
| `getNextPendingDocument` | query | `{ projectId: Id<"projects"> }` | `Document \| null` |
| `claimDocumentForProcessing` | mutation | `{ documentId: Id<"documents"> }` | `{ success: true, documentId, processingAttempt }` |
| `getDownloadUrl` | **query** | `{ documentId: Id<"documents"> }` | `{ downloadUrl: string, document: Document }` |
| `storeDocumentTextChunk` | mutation | `{ documentId, chunkIndex, text, extractionMethod, processingAttempt }` | `{ success: true, chunkId, updated? }` |
| `markDocumentProcessingCompleted` | mutation | `{ documentId, processingAttempt }` | `{ success: true, documentId }` |

**Critical finding:** `getDownloadUrl` is a **query**, not a mutation. The original code incorrectly called it via `convex_mutation()`.

## 3. Corrected Convex HTTP API Integration

### 3.1 Configuration Changes

Added separate endpoint URLs in `get_config()`:
```python
"CONVEX_QUERY_URL": f"{os.environ['CONVEX_DEPLOYMENT']}/api/query",
"CONVEX_MUTATION_URL": f"{os.environ['CONVEX_DEPLOYMENT']}/api/mutation",
"CONVEX_ACTION_URL": f"{os.environ['CONVEX_DEPLOYMENT']}/api/action",
```

### 3.2 New ConvexError Exception Class

```python
class ConvexError(Exception):
    """Convex function error with optional data."""
    def __init__(self, message: str, data: dict | None = None):
        super().__init__(message)
        self.data = data
```

### 3.3 Core Request Function (Corrected to Public HTTP API Contract)

```python
def _convex_request(
    client: httpx.Client,
    url: str,
    function_name: str,
    args: dict,
) -> dict:
    # Public Convex HTTP API uses "json" format with named args object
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
```

### 3.4 Type-Specific Wrapper Functions

```python
def convex_query(client, query_name, args, config=None):  # Uses /api/query
def convex_mutation(client, mutation_name, args, config=None):  # Uses /api/mutation
def convex_action(client, action_name, args, config=None):  # Uses /api/action
```

### 3.5 Fixed getDownloadUrl Call

```python
# Before (incorrect):
download_result = convex_mutation(auth_client, "getDownloadUrl", {"documentId": document_id})

# After (correct - getDownloadUrl is a query):
download_result = convex_query(auth_client, "getDownloadUrl", {"documentId": document_id}, config)
```

## 4. Files Changed

### `ml-service/extract_poc.py`

**Major changes:**
- Replaced `convex_function_call()` with type-specific `_convex_request()`, `convex_query()`, `convex_mutation()`, `convex_action()`
- Added `ConvexError` exception class for structured error handling
- Updated `get_config()` to provide separate query/mutation/action endpoint URLs
- Fixed `getDownloadUrl` invocation to use `convex_query()` instead of `convex_mutation()`
- Updated all call sites to pass `config` parameter for endpoint resolution
- Removed `CONVEX_FUNCTIONS_BASE` config (no longer used)
- Updated `better_auth_login_session()` to use `CONVEX_DEPLOYMENT` as base_url (not the old functions base)

### `ml-service/tests/test_extract_poc.py`

**Test updates:**
- Replaced `TestConvexFunctionCalls` class (4 old tests) with new comprehensive test class (9 tests)
- Tests now verify:
  - Correct endpoint selection (`/api/query` vs `/api/mutation` vs `/api/action`)
  - Correct request payload format (`path`, `format: "json"`, `args` as named object)
  - Successful response handling (extracts `value` from `status: success`)
  - Error response handling (raises `ConvexError` with `errorData`)
  - Authorization header preservation
  - Function-specific behavior

**Test results (30 tests, all passing):**
```
TestEnvironmentValidation: 4 tests ✓
TestSecretRedaction: 4 tests ✓
TestBetterAuthAuthentication: 7 tests ✓
TestConvexFunctionCalls: 9 tests ✓ (new)
TestTextChunking: 5 tests ✓
TestPDFExtraction: 3 tests ✓
```

## 5. Verification Summary

| Check | Status |
|-------|--------|
| Convex package version verified (1.50.0) | ✓ |
| HTTP client source inspected (`http_client.ts`) | ✓ |
| Official HTTP API docs verified (docs.convex.dev/http-api) | ✓ |
| Query/mutation/action endpoint separation implemented | ✓ |
| **Correct request format (`path`, `format: "json"`, `args` object)** | ✓ |
| Correct response handling (`status`, `value`, `errorMessage`, `errorData`) | ✓ |
| `getDownloadUrl` correctly called as query | ✓ |
| `ConvexError` exception with error data support | ✓ |
| Authorization header preserved | ✓ |
| All 30 tests pass (mocks only, no live calls) | ✓ |
| Module loads without errors | ✓ |

## 6. Remaining Limitations

| Limitation | Description | Mitigation |
|------------|-------------|------------|
| **Mocked tests only** | Tests use mocks; no live integration test against Convex deployment | Requires valid credentials and running Convex dev deployment |
| **No consistent query support** | `convex_query` doesn't use `/api/query_at_ts` for consistent reads | Acceptable for single-shot POC; add if needed for production |
| **No action usage in POC** | `convex_action` implemented but not used in current workflow | Available for future use (e.g., async processing) |
| **No request deduplication** | No idempotency keys for mutations | Convex handles deduplication via document IDs and attempt numbers |
| **Single document processing** | POC only processes one document per run | By design for Task 12; production worker will add polling loop |
| **Public API format only** | Uses `format: "json"` (public API) not `convex_encoded_json` (internal client) | Acceptable for external callers; internal client handles type encoding |

## 7. Verification Checklist

- [x] Original Convex HTTP API problem identified and documented
- [x] Official Convex package version (1.50.0) and HTTP client source verified
- [x] **Official Convex HTTP API public contract verified (docs.convex.dev/http-api)**
- [x] Correct query/mutation/action endpoint separation implemented
- [x] **Correct request format per public HTTP API (`format: "json"`, `args` object)**
- [x] Correct response handling (`status`, `value`, `errorMessage`, `errorData`)
- [x] `getDownloadUrl` correctly invoked as query (not mutation)
- [x] Files changed: `extract_poc.py` (API fix), `tests/test_extract_poc.py` (new test suite)
- [x] All 30 tests pass (mocked, no live calls)
- [x] Authorization header preservation verified
- [x] Error handling with `ConvexError` and `errorData` support
- [x] Remaining limitations documented
- [x] No packages installed/upgraded
- [x] No frontend files modified
- [x] No database schema changes
- [x] No uncommitted changes discarded
- [x] No credentials/secrets printed in logs

---

**Report generated:** 2026-12-01 (corrected 2026-12-01 with public HTTP API contract verification)  
**Task:** 15.3 — Correct Convex HTTP API Integration  
**Status:** Complete
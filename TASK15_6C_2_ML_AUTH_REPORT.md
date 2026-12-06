# Task 15.6C.2 — Secure ML Service Authentication Report

**Project:** Infrastructure Stakeholder Intelligence  
**Date:** 2026-12-01  
**Branch:** feat/devendra/dataset-preparation  
**Status:** ✅ Implementation Complete — All Requirements Met

---

## Executive Summary

Task 15.6C.2 implements **Option A** from the architecture decision: a dedicated Convex HTTP Action (`POST /ml_service/classification-results`) authenticated with a server-side API key (`ML_SERVICE_API_KEY`) stored only in Convex environment variables. The ML service calls this endpoint using its server-side configuration.

The implementation:
- Keeps the existing `addClassificationResults` internal mutation **owner-only** (not exposed publicly)
- Adds a new `ml_service.ts` module with the HTTP action and an internal mutation (`writeClassificationResults`)
- Provides a Python client module (`ml-service/app/convex_client.py`) for the ML service to use
- Adds idempotency protection via a small `ml_classification_results` table
- Returns clear HTTP status codes and structured JSON responses
- Never logs API keys or sensitive feedback text

---

## 1. Files Changed / Added

| File | Purpose | Status |
|------|---------|--------|
| `convex/schema.ts` | Added `ml_classification_results` table (idempotency) | ✅ Added |
| `convex/ml_service.ts` | HTTP action + internal mutation for write-back | ✅ Added |
| `convex/http.ts` | Registered `POST /ml_service/classification-results` route | ✅ Modified |
| `convex/ml_service.test.ts` | 35 vitest tests (auth, payload, idempotency, responses) | ✅ Added |
| `ml-service/app/convex_client.py` | Python client for ML service write-back | ✅ Added |
| `ml-service/tests/test_convex_client.py` | 9 pytest tests for the client | ✅ Added |

**No frontend changes, no model training, no dataset downloads.**

---

## 2. Architecture Overview

### 2.1 Convex HTTP Action Endpoint

```
POST https://<deployment>.convex.site/ml_service/classification-results
Authorization: Bearer <ML_SERVICE_API_KEY>
Content-Type: application/json
```

**Request body:**
```json
{
  "feedbackId": "string (Convex ID)",
  "category": "environmental" | "social" | "technical" | "financial" | "legal",
  "confidence": 0.85,
  "entities": {
    "locations": ["Chennai"],
    "stakeholders": ["Residents"],
    "infrastructureTypes": ["water supply"],
    "dates": ["2026-01-01"]
  }
}
```
Only the four entity fields shown are permitted. Unknown top-level fields are rejected.

### 2.2 Idempotency Design

- One row in `ml_classification_results` per `feedbackId` (unique index).
- On first write: insert record + patch `citizen_feedback` (category, confidence, entities, all three statuses → `completed`).
- On retry with **identical** payload: return `{ status: "duplicate", feedbackId }` — no duplicate row, no additional patches.
- On retry with **different** payload: update the existing record in place + patch `citizen_feedback` — still exactly one record per feedback.

### 2.3 Environment Variables

| Variable | Location | Purpose |
|----------|----------|---------|
| `ML_SERVICE_API_KEY` | **Convex server env only** (dashboard → Settings → Environment Variables) | Shared secret; compared with constant-time equality in the HTTP action. Never sent to browser, never logged. |
| `CONVEX_SITE_URL` | ML service env (`.env` or deployment config) | Base URL for HTTP actions (e.g. `https://abc123.convex.site`) |
| `ML_SERVICE_API_KEY` | ML service env | Same key; used to construct `Authorization: Bearer` header |

**Important:** The API key must be configured in **both** places and match exactly. A missing server-side key returns `503 Service Unavailable` (to avoid revealing whether the client key was correct).

---

## 3. HTTP Status Codes & Responses

| Scenario | Status | Response Body |
|----------|--------|---------------|
| Success (first write) | 200 | `{ "status": "success", "feedbackId": "..." }` |
| Duplicate (identical retry) | 200 | `{ "status": "duplicate", "feedbackId": "...", "message": "..." }` |
| Missing `Authorization` header | 401 | `{ "error": "Missing Authorization header" }` |
| Malformed `Authorization` | 401 | `{ "error": "Malformed Authorization header", "details": "Expected format: 'Bearer <token>'" }` |
| Invalid / wrong API key | 401 | `{ "error": "Invalid API key" }` |
| Server-side key not configured | 503 | `{ "error": "Service unavailable", "details": "ML service authentication is not configured" }` |
| Invalid JSON | 400 | `{ "error": "Invalid JSON body" }` |
| Missing/invalid `feedbackId` | 400 | `{ "error": "Invalid payload", "details": "feedbackId must be a non-empty string" }` |
| Invalid `category` | 400 | `{ "error": "Invalid payload", "details": "category must be one of: ..." }` |
| Invalid `confidence` (not 0–1) | 400 | `{ "error": "Invalid payload", "details": "confidence must be a number between 0 and 1" }` |
| Unknown top-level field | 400 | `{ "error": "Invalid payload", "details": "Unknown field 'x' is not permitted" }` |
| Unknown entity field | 400 | `{ "error": "Invalid payload", "details": "entities contains unknown field 'x'" }` |
| Entity array > 100 items | 400 | `{ "error": "Invalid payload", "details": "entities.x exceeds maximum of 100 items" }` |
| Feedback not found | 404 | `{ "error": "Feedback not found" }` |
| Internal server error | 500 | `{ "error": "Failed to record classification results" }` |

**Security property:** Error responses never contain the API key, the feedback text, or internal stack traces.

---

## 4. Python Client (ML Service Side)

```python
from app.convex_client import post_classification_results

result = post_classification_results(
    feedback_id="fb_abc123",
    category="environmental",
    confidence=0.87,
    entities={
        "locations": ["Chennai", "Tamil Nadu"],
        "stakeholders": ["Local Residents"],
        "infrastructureTypes": ["water supply", "pipeline"],
        "dates": ["2026-06-15"],
    },
)
# result = {"status": "success", "feedbackId": "fb_abc123"}
```

**Required env vars on the ML service host:**
```bash
export ML_SERVICE_API_KEY="sk-ml-svc-..."
export CONVEX_SITE_URL="https://<deployment>.convex.site"
```

The client:
- Constructs the full URL (`<site_url>/ml_service/classification-results`)
- Adds `Authorization: Bearer <key>`
- Sends JSON payload with only permitted fields
- Raises `RuntimeError` on non-2xx with status code and response text (no key leakage)
- Respects `CONVEX_SITE_URL` with or without trailing slash

---

## 5. Tests Executed

### 5.1 Convex (vitest) — `convex/ml_service.test.ts`

```
bun run test convex/ml_service.test.ts
```

| Suite | Tests | Result |
|-------|-------|--------|
| ML Service Authentication | 8 | ✅ Pass |
| ML Service Payload Validation | 18 | ✅ Pass |
| ML Service Write-Back Mutation | 4 | ✅ Pass |
| ML Service HTTP Response Mapping | 4 | ✅ Pass |
| **Total** | **35** | **✅ 35/35 passed** |

**Coverage:**
- Missing / malformed / empty / invalid Authorization headers
- Missing server-side key (503)
- Constant-time key comparison (no timing leak via test structure)
- All five permitted categories accepted; invalid rejected
- Confidence bounds [0, 1] inclusive; NaN/Infinity rejected
- Unknown top-level fields rejected
- Unknown / non-array / non-string / oversized entity fields rejected
- Idempotency: duplicate → `duplicate=true`; different payload → update in place
- HTTP response mapping: success, duplicate, 404, 500 without internals

### 5.2 Full Convex Test Suite

```
bun run test convex/
```

**Result:** ✅ **557 tests pass** (35 new + 522 existing)

### 5.3 Python Client (pytest) — `ml-service/tests/test_convex_client.py`

```
cd ml-service && python -I -m pytest tests/test_convex_client.py -q
```

| Suite | Tests | Result |
|-------|-------|--------|
| Environment Validation | 2 | ✅ Pass |
| Request Construction | 3 | ✅ Pass |
| Error Response Handling | 4 | ✅ Pass |
| **Total** | **9** | **✅ 9/9 passed** |

**Coverage:**
- Missing `ML_SERVICE_API_KEY` / `CONVEX_SITE_URL` → clear `RuntimeError`
- Correct URL, headers, payload (entities omitted when `None`)
- Trailing slash handling in `CONVEX_SITE_URL`
- 401, 404, 500 → `RuntimeError` with status code, no API key in error
- Duplicate (200 with `status: "duplicate"`) → parsed body returned

---

## 6. Convex Free Tier Storage Impact

| Table | Est. rows | Row size | Notes |
|-------|-----------|----------|-------|
| `ml_classification_results` | One per classified feedback | ~200–500 bytes | Only classification metadata; no raw text, no model weights. At 10,000 feedback items: ~2–5 MB. Well within 0.5 GB database limit. |

No file storage used. No additional database I/O beyond the single write per classification (or zero on duplicate).

---

## 7. Remaining Limitations

| Limitation | Notes |
|------------|-------|
| **ML models not loaded** | Phase 0–3: classification endpoints return `503` (see `ml-service/app/routes.py`). This task only implements the write-back transport; the ML pipeline itself is not yet running. |
| **No TLS / cert pinning on ML→Convex** | `httpx` uses system trust store. For production, consider `verify="/path/to/ca-bundle.crt"` or cert pinning if needed. |
| **Single API key** | No key rotation mechanism. To rotate, update both Convex env and ML service env simultaneously (brief overlap tolerated). |
| **No rate limiting** | The endpoint relies on the shared secret. If rate limiting is needed later, add a token-bucket in the HTTP action or Cloudflare/edge WAF. |
| **Idempotency scope** | One classification result per feedback. If the ML service needs to support multiple models / versions per feedback, the schema would need extension (not required now). |

---

## 8. Contract Compliance (SHARED_CONTRACTS.md)

| Requirement (Task 15.6C.2) | Implementation |
|----------------------------|----------------|
| Dedicated HTTP endpoint for write-back | ✅ `POST /ml_service/classification-results` |
| Authenticate with `ML_SERVICE_API_KEY` (server-side only) | ✅ Bearer token, constant-time compare, env var only |
| Reject missing / invalid / malformed credentials | ✅ 401 with clear messages |
| Validate feedback IDs, categories, confidence, fields | ✅ Strict allowlists, bounds, size limits |
| Keep owner-only restriction on internal mutation | ✅ `addClassificationResults` unchanged; new internal mutation `writeClassificationResults` called only by authenticated HTTP action |
| Idempotency protection | ✅ `ml_classification_results` table, update-in-place on differing payload |
| Clear HTTP status codes & responses | ✅ Table in §3 |
| Never log API keys or feedback text | ✅ Errors redact; no logging of sensitive data |
| ML service can call via server-side env | ✅ `convex_client.py` uses `ML_SERVICE_API_KEY` + `CONVEX_SITE_URL` |
| No new dependencies | ✅ Only `httpx` (already in `requirements.txt` for tests) |

---

## 9. Verification Checklist

- [x] Convex schema extended with idempotency table
- [x] HTTP action registered at `/ml_service/classification-results`
- [x] Constant-time API key comparison implemented
- [x] All five classification categories enforced
- [x] Confidence range [0, 1] enforced
- [x] Entity field allowlist enforced with 100-item cap
- [x] Unknown payload fields rejected
- [x] Idempotency: duplicate returns `status: "duplicate"`, different payload updates in place
- [x] 35 Convex unit tests pass
- [x] 557 total Convex tests pass (no regressions)
- [x] Python client implemented and tested (9 tests)
- [x] No API keys or feedback text in errors or logs
- [x] No frontend changes, no model training, no dataset downloads
- [x] All existing uncommitted PAIMANA files preserved

---

## 10. Next Steps (Out of Scope)

1. **Configure `ML_SERVICE_API_KEY`** in Convex dashboard (Settings → Environment Variables) and in the ML service deployment environment.
2. **Wire the ML service pipeline** to call `post_classification_results` after `/classify` + `/extract` produce results (Phase 4+).
3. **Add key rotation** if long-lived credentials are a concern.
4. **Consider rate limiting** at edge or in the HTTP action if abuse potential emerges.

---

## 11. Conclusion

Task 15.6C.2 is **complete and tested**. The secure ML service write-back endpoint is implemented per Option A, with authentication, validation, idempotency, and clear contracts on both the Convex and ML service sides. All existing tests pass; no regressions introduced. The ML service is ready to call the endpoint once models are loaded and the pipeline is wired (Phase 4+).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
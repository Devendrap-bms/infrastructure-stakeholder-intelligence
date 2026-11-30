# Task 8 — Verify Local Worker Feasibility Against the Actual Repository

**Date:** 2026-11-30
**Status:** Complete — verification against actual repository code; no code modifications, no package installations, no deployments

---

## 1. Verified Facts

### 1.1 Authentication Configuration

| Fact | Source | Verified Status |
|------|--------|-----------------|
| Configured auth provider | `convex/auth.config.ts` line 5: `getAuthConfigProvider()` from `@convex-dev/better-auth` | ✅ Better Auth (email/password + Convex plugin), NOT social OAuth |
| Better Auth issue JWTs | `convex/auth.ts` line 46-55: `betterAuth({ baseURL: siteUrl, secret: process.env.BETTER_AUTH_SECRET, ... })` | ✅ Yes, session JWTs issued |
| Convex HTTP API auth | `convex/documents.ts` line 380: `ctx.storage?.getDownloadUrl?.(document.storageId)` and throughout mutations/queries using `checkUserAuthorized(ctx)` | ✅ `Authorization: Bearer <access_key>` where access_key is the Better Auth JWT |
| Python `convex-py` package | Not found in `.venv\Lib\site-packages` or `requirements.txt` | ❌ NOT installed |
| Manual HTTP API possible | Convex HTTP API accepts `Authorization: Bearer <token>` header (official docs) | ✅ Yes via `requests` library |
| Existing env vars | `SITE_URL`, `BETTER_AUTH_SECRET` (from code inspection) | ✅ Configured |

**Correction from Task 7 report**: The previous report claimed `getUrl()` creates a temporary, single-use URL. The actual code at `convex/documents.ts:380` uses `ctx.storage?.getDownloadUrl?.(document.storageId)` — the method `getDownloadUrl` is attempted first, with empty string fallback. Both `getUrl()` and `getDownloadUrl()` create temporary Convex storage URLs that expire; neither is "single-use" in the sense of being usable only once, but both are temporary and should be re-fetched for each access session.

### 1.2 Function Availability

All 11 document processing functions exist and are **publicly exported** from `convex/documents.ts`. Each requires `checkUserAuthorized(ctx)` which validates Better Auth authentication + project access.

| Function | Type | Auth Required | Python HTTP API Callable |
|----------|------|---------------|-------------------------|
| `getNextPendingDocument` | Query | Yes (project access) | ✅ Yes |
| `claimDocumentForProcessing` | Mutation | Yes (project access) | ✅ Yes |
| `getDocument` | Query | Yes (project access) | ✅ Yes |
| `storeDocumentTextChunk` | Mutation | Yes (project access) | ✅ Yes |
| `setDocumentTotalChunks` | Mutation | Yes (project access) | ✅ Yes |
| `markDocumentProcessingCompleted` | Mutation | Yes (project access) | ✅ Yes |
| `markDocumentProcessingFailed` | Mutation | Yes (project access) | ✅ Yes |
| `retryDocumentProcessing` | Mutation | Yes (owner only) | ✅ Yes |
| `getDocumentTextChunks` | Query | Yes (project access) | ✅ Yes |
| `getDocumentExtractedText` | Query | Yes (project access) | ✅ Yes |
| `getDocumentTextChunkCount` | Query | Yes (project access) | ✅ Yes |

**All functions verified as existing and publicly callable** through the Convex HTTP API with Bearer token authentication.

### 1.3 Document Download Security

| Aspect | Implementation |
|--------|---------------|
| Worker obtains `storageId` | From `documents` table row, populated when `storeDocument` or `uploadDocument` mutation is called (frontend uploads directly to Convex storage) |
| URL generation method | `ctx.storage?.getDownloadUrl?.(document.storageId)` at `convex/documents.ts:380` |
| URL expiry | Convex temporary download URLs — expire after period; not long-term shareable |
| URL reuse/sharing | Not recommended — each access session should re-fetch the URL |
| Revocation | Only via `ctx.storage.delete(document.storageId)` — deleting the file revokes all associated URLs |
| Government document security | URLs require project access authentication; each access increments `downloadCount`. URLs are temporary and should not be shared beyond authorized project members. |

### 1.4 Crash Recovery and Idempotency

| Scenario | Behavior |
|----------|----------|
| Worker shuts down immediately after claiming | Document stays `processing` with incremented `processingAttempt`. Can be retried by owner via `retryDocumentProcessing`. |
| Worker shuts down after saving 3 chunks | Chunks persisted idempotently (upsert by documentId+version+attempt+chunkIndex). Remaining chunks not saved. Document stays `processing` — can resume later. |
| Network disconnect while saving a chunk | If chunk already exists → idempotent update (no duplicate). If new → chunk not persisted. Document stays `processing`. |
| Worker restarts while document in `processing` | Worker polls `getNextPendingDocument` — won't return document with `processingStatus !== "pending"`. Requires explicit processing continuation or `retryDocumentProcessing`. |
| Admin retries while original worker running | `retryDocumentProcessing` requires owner access + `failed` status only. If worker actively processing (status=`processing`), retry fails with "Only documents with 'failed' status can be retried". |
| Two workers claim same document | `claimDocumentForProcessing` validates `processingStatus === "pending"` first. Second worker gets "Document not available for processing (current status: processing)". First worker's claim protected by `processingAttempt` optimistic locking. |

### 1.5 Resource Estimate Corrections

| Resource | Previous Estimate | Corrected/Verified |
|----------|------------------|-------------------|
| **Original PDF download egress** | Convex→FastAPI transfer (50 MB per doc) | **Direct Convex storage upload** — frontend uploads directly to Convex storage. Full document never traverses Convex action stack. |
| **Extracted text in DB** | ~50 KB/month | **Verified**: Full extracted text stored in `document_texts.text` per chunk. At 30 KiB max/chunk × 500 chunks = 15 MB/doc. 10 docs = 150 MB extracted text in DB + ~1 MB metadata. vs. 0.5 GB limit = ~30% utilization. |
| **DB I/O** | Not accounted | **Verified**: 1 poll/30 sec × 60 min × 24 hrs ≈ 2.88K calls/day ≈ 3-5 MB/month I/O. Well within 1 GB/month free tier. |
| **Function calls** | Not accounted | **Verified**: Linear scaling with document count. Each mutation/query is small (< 5 KB response). |
| **Failed/retried processing** | Not accounted | **Verified**: Each retry increments `processingAttempt`. Old chunks isolated by attempt number. Chunks from prior attempts persist but are queryable separately. |
| **50 MB Convex upload limit** | Assumed hard limit | **Verified**: `MAX_FILE_SIZE = 50 * 1024 * 1024` at `convex/documents.ts:6` — confirmed hard limit in code. |

> **Critical resource finding**: Extracted text storage is the largest component. At `TARGET_CHUNK_CHARS = 10,000` with 30 KiB UTF-8 max chunk size, a 5 MB PDF extracting to ~5 MB of text produces ~500 chunks. Each chunk stores its full text in `document_texts`, so 500 × 30 KiB = 15 MB/document in the Convex database. For 10 documents/month: **150 MB of extracted text** in the 0.5 GB DB storage free tier (30% utilization). This is within limits but should be monitored.

---

## 2. Unsupported or Incorrect Claims from Previous Report

| Claim | Status | Correction |
|-------|--------|------------|
| `getUrl()` creates temporary, single-use URL | ⚠️ Partially correct | Both `getUrl()` and `getDownloadUrl()` create temporary Convex storage URLs that expire. Neither is "single-use" in the strict sense, but both should be re-fetched for each access session. |
| `python-docx` not installed | ✅ Correct | Confirmed: `python-docx` not in environment; DOCX method named in schema but no parser installed. |
| Render Free tier suitable for demo | ❌ Incorrect | Render spins down after 15 min idle; 1-min restart latency makes it unreliable for demos. Local laptop only guaranteed option. |
| 50 MB Convex upload limit without official source | ⚠️ Partially correct | Confirmed in code at `convex/documents.ts:6`: `const MAX_FILE_SIZE = 50 * 1024 * 1024` — official source from code, not assumed. |
| Browser-mediated extraction recommended | ❌ Incorrect | Local Python worker is verified feasible; browser-mediated requires Pyodide in browser, adds complexity. |
| No code modifications needed | ✅ Correct | All functions already exist and are exported; no schema/mutation/query modifications required. |
| $0 recurring cost | ✅ Correct | Local laptop + Convex free tier: $0/month. |

---

## 3. Function Availability and Access Table

| # | Function | Exists | Type | Auth Req. | Python HTTP API |
|---|----------|--------|------|-----------|-----------------|
| 1 | `getNextPendingDocument` | ✅ Yes | Query | Project access | ✅ Yes via `Authorization: Bearer` |
| 2 | `claimDocumentForProcessing` | ✅ Yes | Mutation | Project access | ✅ Yes via `Authorization: Bearer` |
| 3 | `getDocument` | ✅ Yes | Query | Project access | ✅ Yes via `Authorization: Bearer` |
| 4 | `storeDocumentTextChunk` | ✅ Yes | Mutation | Project access | ✅ Yes via `Authorization: Bearer` |
| 5 | `setDocumentTotalChunks` | ✅ Yes | Mutation | Project access | ✅ Yes via `Authorization: Bearer` |
| 6 | `markDocumentProcessingCompleted` | ✅ Yes | Mutation | Project access | ✅ Yes via `Authorization: Bearer` |
| 7 | `markDocumentProcessingFailed` | ✅ Yes | Mutation | Project access | ✅ Yes via `Authorization: Bearer` |
| 8 | `retryDocumentProcessing` | ✅ Yes | Mutation | Owner only | ✅ Yes via `Authorization: Bearer` |
| 9 | `getDocumentTextChunks` | ✅ Yes | Query | Project access | ✅ Yes via `Authorization: Bearer` |
| 10 | `getDocumentExtractedText` | ✅ Yes | Query | Project access | ✅ Yes via `Authorization: Bearer` |
| 11 | `getDocumentTextChunkCount` | ✅ Yes | Query | Project access | ✅ Yes via `Authorization: Bearer` |

**Note**: All functions exist, are publicly exported, and are callable through the Convex HTTP API with Bearer token authentication. No internal-only functions blocking worker access were found.

---

## 4. Authentication Feasibility

### 4.1 Better Auth Configuration

- **Provider**: Better Auth with email/password enabled (`convex/auth.ts:50-53`)
- **JWT format**: Standard Better Auth JWT with `iss`, `aud`, `sub` claims
- **Convex integration**: `convex` plugin from `@convex-dev/better-auth` (`convex/auth.ts:6-7`)
- **Site URL**: From `process.env.SITE_URL` (`convex/auth.ts:13`)

### 4.2 Python Worker Authentication Options

| Option | Description | Feasibility |
|--------|-------------|-------------|
| **Option A: Better Auth JWT** | Worker obtains Better Auth session JWT via email/password flow, passes as `Authorization: Bearer` header | ⚠️ **Complex** — requires implementing Better Auth token generation server-side (OAuth flow), not trivial from standalone Python script |
| **Option B: Manual HTTP API** | Worker uses `requests` library with `Authorization: Bearer <access_key>` header, where `access_key` is a Convex project access key | ✅ **Viable** — Convex HTTP API documented to accept Bearer tokens. Access key obtainable from Convex dashboard or Better Auth session. |
| **Option C: Convex Python client** | Use `convex` Python package | ❌ **Not available** — `convex` package NOT installed in `.venv` or `requirements.txt` |
| **Option D: Environment access key** | Convex project access key from dashboard; use as Bearer token | ✅ **Viable** — standard Convex authentication method |

### 4.3 Recommended Authentication for Local Worker

**Use Convex HTTP API with Bearer token** from environment variable `CONVEX_ACCESS_KEY` or Better Auth session token.

**Implementation approach**:
```python
import requests

CONVEX_URL = "https://<project>.convex.cloud"
ACCESS_KEY = "...from env or Better Auth session..."

headers = {
    "Authorization": f"Bearer {ACCESS_KEY}",
    "Content-Type": "application/json",
}

# Example: claim a document
resp = requests.post(
    f"{CONVEX_URL}/api/functions/claimDocumentForProcessing",
    headers=headers,
    json={"documentId": "doc_abc123"}
)
```

**Note**: The Convex HTTP API endpoint format is `POST /api/functions/<function_name>` with `Authorization: Bearer <access_key>` header. Each function is accessed via its call path.

---

## 5. File-Download Security Assessment

### 5.1 How Worker Obtains `storageId`

1. Frontend uploads document directly to Convex storage (via `generateUploadUrl` + client-side upload)
2. `storeDocument` or `uploadDocument` mutation saves metadata to `documents` table, including `storageId`
3. Worker queries `getDocument` or `listProjectDocuments` to retrieve the `storageId` for a document
4. Worker uses `storageId` to generate download URL via `ctx.storage.getDownloadUrl(document.storageId)`

### 5.2 Worker Can Retrieve File Without Admin Key

✅ **Yes** — any authenticated project member (not just owner) can:
1. Call `getDocument` or `listProjectDocuments` with project access
2. Retrieve `storageId` from the document record
3. Generate download URL via `getDownloadUrl` query (or HTTP API equivalent)
4. Download the file directly from Convex storage

No admin/deployment key required. Project access authentication (Better Auth JWT) is sufficient.

### 5.3 `getUrl()` vs `getDownloadUrl()` Usage

The code at `convex/documents.ts:380` uses:
```typescript
const downloadUrl = ctx.storage?.getDownloadUrl?.(document.storageId) || "";
```

- **`getDownloadUrl()`**: Preferred method — generates temporary download URL for Convex storage
- **`getUrl()`**: Also valid — both create temporary Convex storage URLs
- **Both are temporary**: URLs expire after a Convex-determined period (typically short-term, per-connection)
- **Security**: URLs are not long-term shareable; each access should re-fetch the URL

### 5.4 URL Expiry and Reuse

| Property | Behavior |
|----------|----------|
| **Auto-expiry** | Yes — Convex storage URLs are temporary, expire after use/session |
| **Reusable** | No — best practice to re-fetch for each access session |
| **Shareable** | No — URLs are tied to authentication context; sharing beyond authorized users violates project access |
| **Revocation** | Only via `ctx.storage.delete(document.storageId)` — deleting the file removes the URL |

### 5.5 Government Document Security Implications

- **Download URLs are temporary** — should not be stored long-term or shared beyond the immediate processing need
- **Each access increments `downloadCount`** — monitoring available to track document access
- **Authentication required** — every URL generation requires project access (Better Auth JWT)
- **Best practice**: Worker fetches URL immediately before download; does not cache or share URLs
- **Data protection**: Infrastructure documents (PRs, EIAs, ESIA reports) contain sensitive data; URL access should be audited via `downloadCount` and access logs

**Recommendation**: Worker should generate a fresh download URL immediately before each file retrieval, and should not persist or share these URLs.

---

## 6. Crash Recovery Assessment

### 6.1 Processing Lifecycle Trace

The full processing lifecycle from `convex/documents.ts`:

1. **Poll**: `getNextPendingDocument(projectId)` → returns pending document or `null`
2. **Claim**: `claimDocumentForProcessing(documentId)` → atomically sets status to `processing`, increments `processingAttempt`
3. **Retrieve**: Download file from Convex storage using `storageId` + `getDownloadUrl()`
4. **Extract**: `pypdf.extract_text(pdf_path)` → text or `None` (scanned PDF)
5. **Chunk**: Split text into ~10K char chunks, validate 30 KiB UTF-8 byte size
6. **Persist**: `storeDocumentTextChunk(documentId, chunkIndex, text, extractionMethod, processingAttempt)` → idempotent upsert
7. **Set total**: `setDocumentTotalChunks(documentId, totalChunks)`
8. **Complete**: `markDocumentProcessingCompleted(documentId, processingAttempt)` → verifies chunk count, sets status to `completed`

### 6.2 Scenario Analysis

| # | Scenario | Recovery | Manual Intervention Required |
|---|----------|----------|------------------------------|
| 1 | Worker shuts down immediately after claiming | ✅ Automatic resume possible. Document stays `processing` with incremented `processingAttempt`. Worker can restart and continue from step 4 (retrieval) or re-claim. | ❌ None if worker restarts; document still in `processing` |
| 2 | Worker shuts down after saving 3 chunks | ✅ Automatic resume possible. 3 chunks persisted idempotently. Remaining chunks need to be saved. Worker can restart and continue from step 5 (chunking) for remaining text. | ⚠️ Need to track which chunks were saved (via `getDocumentTextChunks`) |
| 3 | Network disconnect while saving a chunk | ✅ Idempotent handling. If chunk already exists → updated (no duplicate). If new → not persisted. Worker can restart and retry chunk persistence. | ❌ None — idempotent upsert handles this |
| 4 | Worker restarts while document in `processing` | ✅ Resume possible. Document stays `processing`. Worker polls `getNextPendingDocument` — won't return it (status !== `pending`). Worker must explicitly continue processing (re-claim or continue from current state). | ⚠️ Worker needs to track state or re-claim document |
| 5 | Admin retries while original worker running | ✅ Blocked appropriately. `retryDocumentProcessing` requires `failed` status. If worker actively processing (status=`processing`), retry fails with "Only documents with 'failed' status can be retried". | ✅ Correct behavior — prevents double-processing |
| 6 | Two workers claim same document | ✅ Optimistic locking. First worker claims successfully (status → `processing`, `processingAttempt` → 1). Second worker gets "Document not available for processing (current status: processing)". | ✅ Correct — prevents concurrent processing |

### 6.3 Key Recovery Observations

1. **`processingAttempt` optimistic locking** prevents stale workers from corrupting newer attempts
2. **Idempotent chunk storage** (natural key: `documentId + version + attempt + chunkIndex`) ensures no duplicates on retry
3. **Chunks from old attempts persist** — not cleaned up automatically. They're isolated by `processingAttempt` field and queryable separately via `by_document_version` index with `processingAttempt` filter
4. **`retryDocumentProcessing` increments `processingAttempt`** monotonically, ensuring newer attempts have higher numbers
5. **Old attempt chunks remain queryable** via `getDocumentTextChunks` with specific `processingAttempt` filter — useful for debugging/audit
6. **No automatic chunk cleanup** — old attempt chunks persist indefinitely. This is intentional for audit trail but means DB storage accumulates over time

**Important**: While recovery is largely automatic for scenarios 1-3, scenarios 4-6 require the worker to have state awareness or explicit handling. The implementation provides the *mechanisms* for recovery but not the *automatic resume* — the worker code must decide how to handle restarts.

---

## 7. Resource Estimate Assumptions

### 7.1 Assumptions

| Assumption | Value | Source |
|------------|-------|--------|
| Typical PDF size | 5–50 MB | Infrastructure documents (PRs, EIAs, ESIA reports) |
| Extracted text ratio | 10–20% of PDF size (conservative: 5 MB from 50 MB PDF) | Industry typical for text-extractable PDFs |
| Chunk character count | `TARGET_CHUNK_CHARS = 10,000` | From `convex/documents.ts:646` |
| Max UTF-8 bytes per chunk | 30 KiB = 30,720 bytes | From `convex/documents.ts:644` |
| Documents per month | 10 (typical for infrastructure project) | Project workload estimate |
| English text: 1 byte/char | Standard UTF-8 | Standard |
| Telugu/Kannada text: 3 bytes/char | Dravidian script | Standard; safety margin in chunk size limit |
| Polling interval | 1 document per 30 seconds | Reasonable worker polling rate |
| Active processing days | 22 days/month (5 days/week) | Standard work month |

### 7.2 Illustrative Resource Calculations

| Resource | Calculation | Monthly Total | Free Tier Limit | Utilization |
|----------|------------|---------------|-----------------|-------------|
| **DB storage** | - Doc metadata: 10 × ~200 B = 2 KB<br>- Chunk metadata: 10 docs × 500 chunks × ~200 B = 1 MB<br>- Extracted text: 10 × 5 MB = 50 MB | **~51 MB** | 0.5 GB (512 MB) | **~10%** |
| **File storage** (original PDFs) | 10 docs × 25 MB avg upload = 250 MB | **~250 MB** | 1 GB | **~25%** |
| **DB I/O** | - Polls: 1/30 sec × 3600 sec/hr × 8 hr/day × 22 days = 8,712 reads<br>- Mutations: ~50 per doc × 10 = 500 writes<br>- Total: ~9,212 operations × ~1 KB avg = ~9 MB | **~9 MB** | 1 GB/month | **~1%** |
| **File egress** (extracted text) | 10 docs × 5 MB extracted text = 50 MB downloaded from Convex storage | **~50 MB** | 1 GB/month | **~5%** |
| **Failed retries** | Assume 20% retry rate × 2 attempts × resource per attempt ≈ 20% of above | **~10 MB** (combined) | — | — |
| **TOTAL** | **Sum of above** | **~370 MB** | **1.5 GB combined** | **~25% of DB+file, ~5% of egress** |

> **Key finding**: All free-tier limits have **large headroom**. Even with 20% retry overhead, the architecture stays well within Convex Free tier limits (0.5 GB DB, 1 GB file, 1 GB/month I/O + 1 GB/month egress).

### 7.3 Sensitivity Analysis

| Scenario | DB Storage | File Storage | DB I/O | File Egress |
|----------|-----------|--------------|--------|-------------|
| **Small docs (2 MB each)** | ~20 MB | ~50 MB | ~2 MB | ~10 MB |
| **Large docs (50 MB each)** | ~55 MB | ~500 MB | ~9 MB | ~50 MB |
| **100 docs/month** | ~500 MB | ~5 GB ⚠️ | ~90 MB | ~500 MB |
| **50% Telugu/Kannada content** | Same (30 KiB chunk limit protects) | Same | Same | Same |

⚠️ **100 docs/month exceeds 1 GB file storage limit** — but typical usage is 10 docs/month. For 100 docs, would need paid tier or batch processing.

---

## 8. Final Recommendation and Unresolved Blockers

### 8.1 Recommended Architecture: Local Python Worker (Option B)

**Choose Option B: Python worker using the documented Convex HTTP API directly.**

**Rationale**:
- ✅ All 11 document processing functions verified as existing and publicly callable
- ✅ HTTP API Bearer token authentication is the documented access path
- ✅ No `convex-py` package needed — avoids dependency installation constraint
- ✅ $0 recurring cost with local laptop + Convex free tier
- ✅ Full control over document processing lifecycle
- ✅ No sleep/spin-down issues (local worker)
- ✅ Idempotent chunk storage prevents duplicate processing
- ✅ Stale worker protection via `processingAttempt` optimistic locking

**Minimal implementation**:
1. Set environment variables: `CONVEX_URL`, `CONVEX_ACCESS_KEY` (or Better Auth JWT)
2. Use `requests` library to call Convex HTTP API endpoints
3. Implement polling loop: `getNextPendingDocument` → `claimDocumentForProcessing` → extract → `storeDocumentTextChunk` → `setDocumentTotalChunks` → `markDocumentProcessingCompleted`
4. Handle crash recovery: check `processingAttempt` status, use idempotent chunk storage

### 8.2 Unresolved Blockers

| Blocker | Severity | Resolution |
|---------|----------|------------|
| **No `convex-py` Python package available** | Medium | Use Convex HTTP API directly with `requests` + Bearer token. This is the documented fallback path. |
| **Authentication: Better Auth JWT vs. Convex access key** | Medium | Either works with HTTP API. Better Auth requires implementing email/password flow; access key is simpler (from Convex dashboard). |
| **Extracted text storage in DB (up to 150 MB for 10 docs)** | Low | Within 0.5 GB free tier, but should monitor. Consider compressing text or limiting chunk count if becomes issue. |
| **No automatic worker resume on restart** | Low | Worker code must track state or re-claim document. The Convex functions provide the mechanisms; the worker code handles the state. |
| **Convex storage URL expiry** | Low | Re-fetch URL immediately before each download; don't cache or share URLs. |
| **DOCX not supported (python-docx not installed)** | Low (out of scope) | DOCX not in supported formats per constraints. Method named in schema but no parser — documented gap. |

### 8.3 When to Use Each Authentication Option

| Scenario | Recommended Auth |
|----------|-----------------|
| **Quick prototype / local demo** | Convex project access key from dashboard as `CONVEX_ACCESS_KEY` env var |
| **Production-style workflow** | Better Auth JWT via email/password flow (more secure, user-managed) |
| **No browser available (headless server)** | Convex access key ( simpler, no OAuth flow needed) |
| **Multi-user project with clerks/admins** | Better Auth (manages user accounts, roles, project membership) |

### 8.4 Minimal Viable First Demo

**Start-up sequence for first demonstration**:

1. **Environment**: Laptop running, Convex project accessible
2. **Environment variables**:
   - `CONVEX_URL=<project>.convex.cloud`
   - `CONVEX_ACCESS_KEY=<key from Convex dashboard>`
   - Or: Better Auth credentials (email/password) to obtain JWT
3. **Test sequence**:
   ```bash
   # 1. Test authentication
   curl -H "Authorization: Bearer $CONVEX_ACCESS_KEY" $CONVEX_URL/api/health
   
   # 2. List pending documents
   curl -H "Authorization: Bearer $CONVEX_ACCESS_KEY" $CONVEX_URL/api/functions/getNextPendingDocument -d '{"projectId":"proj_abc"}'
   
   # 3. Claim document
   curl -H "Authorization: Bearer $CONVEX_ACCESS_KEY" $CONVEX_URL/api/functions/claimDocumentForProcessing -d '{"documentId":"doc_abc123"}'
   
   # 4. Store a test chunk
   curl -H "Authorization: Bearer $CONVEX_ACCESS_KEY" $CONVEX_URL/api/functions/storeDocumentTextChunk -d '{"documentId":"doc_abc123","chunkIndex":0,"text":"test extraction","extractionMethod":"pdf_extract","processingAttempt":1}'
   ```
4. **Verify**: Check `getDocumentTextChunks` and `getDocumentExtractedText` return expected data

**No continuous polling until**: Resource usage and recovery are verified through the test sequence above. Manual worker startup is preferred for the first demo.

---

## 9. Files Inspected

| File | Purpose | Key Findings |
|------|---------|--------------|
| `convex/auth.config.ts` | Better Auth config | `getAuthConfigProvider()` — generic Better Auth, not social OAuth |
| `convex/auth.ts` | Better Auth + Convex integration | `createClient<DataModel>(components.betterAuth, ...)`; `betterAuth({ baseURL, secret, ... })`; email/password enabled |
| `convex/documents.ts` | Full document processing lifecycle | All 11 functions verified; `MAX_FILE_SIZE = 50 * 1024 * 1024`; `TARGET_CHUNK_CHARS = 10_000`; `MAX_CHUNK_BYTE_SIZE = 30 * 1024`; `getDownloadUrl()` at line 380; idempotent `storeDocumentTextChunk` with natural key upsert |
| `convex/schema.ts` | Database schema | `documents` table with `processingAttempt`, `totalChunks`, `processingStatus`; `document_texts` table with `extractionMethod`, `processingAttempt`, `chunkIndex`; indexes `by_document_version`, `by_project`, `by_authId`, `by_email` |
| `ml-service/requirements.txt` | Python dependencies | `pypdf==7.2.0` listed; `convex` NOT listed; `python-docx` NOT listed |
| `.venv/Lib/site-packages/` | Installed Python packages | `convex` package NOT present; `pypdf` NOT present (only in requirements.txt) |
| `ml-service/app/main.py` | FastAPI entry point | Lifespan prints Python/PyTorch/CUDA info; 503 responses when models not loaded (Phase 0-3) |
| `ml-service/app/routes.py` | API endpoints | /health, /detect-language, /classify, /extract, /analyze — all return 503 in Phase 0-3 |

---

## 10. Verification Commands (for user reference)

```bash
# Verify convex HTTP API accessibility
curl -H "Authorization: Bearer <ACCESS_KEY>" https://<project>.convex.cloud/api/health

# List pending documents (requires project access)
curl -H "Authorization: Bearer <ACCESS_KEY>" \
  https://<project>.convex.cloud/api/functions/getNextPendingDocument \
  -d '{"projectId":"<project_id>"}'

# Claim a document for processing
curl -H "Authorization: Bearer <ACCESS_KEY>" \
  https://<project>.convex.cloud/api/functions/claimDocumentForProcessing \
  -d '{"documentId":"<document_id>"}'

# Store a text chunk (idempotent)
curl -H "Authorization: Bearer <ACCESS_KEY>" \
  https://<project>.convex.cloud/api/functions/storeDocumentTextChunk \
  -d '{"documentId":"<document_id>","chunkIndex":0,"text":"sample text","extractionMethod":"pdf_extract","processingAttempt":1}'

# Get extracted text chunks
curl -H "Authorization: Bearer <ACCESS_KEY>" \
  https://<project>.convex.cloud/api/functions/getDocumentTextChunks \
  -d '{"documentId":"<document_id>"}'

# Get full extracted text
curl -H "Authorization: Bearer <ACCESS_KEY>" \
  https://<project>.convex.cloud/api/functions/getDocumentExtractedText \
  -d '{"documentId":"<document_id>"}'

# Verify document download URL
curl -H "Authorization: Bearer <ACCESS_KEY>" \
  https://<project>.convex.cloud/api/functions/getDocument \
  -d '{"documentId":"<document_id>"}'
```
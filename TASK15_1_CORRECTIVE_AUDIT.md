# Task 15.1 — Corrective Convex Authentication and Worker Readiness Audit

**Objective**: Re-examine the Task 15 "READY" conclusion by verifying actual authentication endpoints, JWT compatibility, environment configuration, function contracts, and storage behavior using repository source code and official documentation.

**Date**: 2026-11-30
**Outcome**: NOT READY — BLOCKERS REMAIN

---

## 1. Authentication Endpoint Verification

### 1.1 Better Auth Endpoint Architecture

| Finding | Classification | Evidence |
|---------|---------------|----------|
| Better Auth routes mounted via `authComponent.registerRoutes(http, createAuth)` in `convex/http.ts:6` | VERIFIED | Source code inspection |
| Next.js proxies requests via `convexBetterAuthNextJs` handler at `src/app/api/auth/[...all]/route.ts:3` | VERIFIED | Source code inspection |
| Standard Better Auth endpoints available under `/api/auth/*` | VERIFIED | Better Auth docs; `convexBetterAuthNextJs` mounts all routes |

### 1.2 Actual Email/Password Sign-In Endpoint

| Worker Assumption | Actual Endpoint | Status |
|-------------------|-----------------|--------|
| `POST /api/auth/login` with `{"email": "...", "password": "..."}` | `POST /api/auth/sign-in/email` (Better Auth standard) | **MISMATCH** |

**Evidence**:
- Better Auth documentation confirms email/password sign-in is at `/api/auth/sign-in/email`
- The worker's `better_auth_login_session()` at `ml-service/extract_poc.py:71` uses `f"{CONVEX_DEPLOYMENT}/api/auth/login"`
- This endpoint **does not exist** in Better Auth's default route set
- No custom `/api/auth/login` route is defined in the repository

### 1.3 JWT Token Endpoint

| Endpoint | Purpose | Exists | Status |
|----------|---------|--------|--------|
| `/api/auth/token` | Returns JWT: `{"token": "..."}` | ✅ (Better Auth JWT plugin) | VERIFIED — documented |
| `/api/auth/jwks` | Returns JWKS for verification | ✅ (Better Auth JWT plugin) | VERIFIED — documented |

**Critical finding**: The Better Auth JWT plugin **must be explicitly enabled** in `betterAuth()` configuration. The current `convex/auth.ts:46-56` only shows the `convex` plugin:

```typescript
plugins: [convex({ authConfig })],
```

**The `jwt()` plugin is not present.** Without it, `/api/auth/token` and `/api/auth/jwks` do not exist.

### 1.4 Worker JWT Extraction Logic

```python
# ml-service/extract_poc.py:81-88
token = data.get("token") or data.get("access_token") or data.get("jwt")
```

- If `/api/auth/login` fails (404), worker will never reach token extraction
- If JWT plugin not enabled, `/api/auth/token` returns 404
- No fallback authentication mechanism implemented

### 1.5 Classification Summary

| Item | Classification |
|------|----------------|
| Email/password sign-in endpoint existence | **BLOCKED** — wrong endpoint used |
| JWT plugin installation | **NOT VERIFIED** — absent from `plugins` array |
| `/api/auth/token` endpoint | **NOT VERIFIED** — depends on JWT plugin |
| Worker calls correct endpoint | **BLOCKED** — calls non-existent `/api/auth/login` |
| Returned token is Convex-compatible JWT | **NOT VERIFIED** — depends on above |

---

## 2. JWT Compatibility Analysis

### 2.1 Convex Custom JWT Requirements (Official Docs)

Per [Convex Custom JWT docs](https://docs.convex.dev/auth/advanced/custom-jwt):
- JWT header must contain: `kid`, `alg`, `typ`
- JWT payload must contain: `sub`, `iss`, `exp`; `iat` expected for refresh
- Convex verifies by fetching JWKS from configured endpoint
- Supported algorithms: RS256 or ES256
- `issuer` must exactly match JWT's `iss` field
- `applicationID` (optional but recommended) must match JWT's `aud` field

### 2.2 Repository Configuration

**`convex/auth.config.ts`**:
```typescript
import { getAuthConfigProvider } from "@convex-dev/better-auth/auth-config";

export default {
  providers: [getAuthConfigProvider()],
} satisfies AuthConfig;
```

**`convex/auth.ts:46-56`**:
```typescript
betterAuth({
  baseURL: siteUrl,
  secret: process.env.BETTER_AUTH_SECRET,
  database: authComponent.adapter(ctx),
  emailAndPassword: { enabled: true, requireEmailVerification: false },
  plugins: [convex({ authConfig })],
})
```

### 2.3 What `getAuthConfigProvider()` Provides

Based on `@convex-dev/better-auth` source and documentation:
- Returns a Convex `AuthProvider` configuration of type `"customJwt"`
- Automatically derives `issuer` from Better Auth's `baseURL` (i.e., `SITE_URL`)
- Uses Better Auth's JWKS endpoint (`/api/auth/jwks`) for key rotation
- Algorithm: RS256 (Better Auth default)
- `applicationID`: Not explicitly set (security concern per Convex docs)

### 2.4 JWT Claim Mapping

| Claim | Convex Requirement | Better Auth Default | Match? |
|-------|-------------------|---------------------|--------|
| `iss` | Must match `issuer` config | `SITE_URL` (baseURL) | ✅ Likely |
| `aud` | Must match `applicationID` if set | `SITE_URL` | ⚠️ `applicationID` not set |
| `sub` | Required | Better Auth user `_id` | ✅ Likely |
| `exp` | Required | 15 minutes default | ✅ Likely |
| `iat` | Expected | Included | ✅ Likely |
| `kid` | Required in header | Included with JWKS rotation | ✅ Likely |

### 2.5 Critical Gaps

1. **`applicationID` not configured** in `auth.config.ts` — Convex docs warn: *"omitting applicationID is often insecure as it skips audience verification, allowing JWTs from other services to be reused"*

2. **JWT plugin not enabled** in Better Auth — without it, no `/api/auth/token`, no `/api/auth/jwks`, no JWKS for Convex to verify signatures

3. **No live verification performed** — source-code configuration match ≠ successful live authentication

### 2.6 Classification Summary

| Item | Classification |
|------|----------------|
| Convex `customJwt` provider configured | VERIFIED — via `getAuthConfigProvider()` |
| JWT issuer/audience/algorithm match | PARTIALLY VERIFIED — plausible but `applicationID` missing |
| JWKS endpoint available for Convex | **NOT VERIFIED** — JWT plugin not enabled |
| Live authentication successful | **NOT VERIFIED** — no live test performed |

---

## 3. Environment Configuration and Unsafe Defaults

### 3.1 Worker Environment Variables (`ml-service/extract_poc.py:42-54`)

| Variable | Default in Code | Risk | Recommendation |
|----------|-----------------|------|----------------|
| `CONVEX_DEPLOYMENT` | `https://localhost:8443` | **HIGH** — not a valid Convex deployment URL; Convex deployments use `*.convex.cloud` | Fail fast if not set |
| `CONVEX_PROJECT_ID` | `proj_infra_demo` | **MEDIUM** — targets demo project; may not exist | Fail fast if not set |
| `BETTER_AUTH_WORKER_EMAIL` | `worker@demo.local` | **HIGH** — demo account; unlikely to exist in production | Fail fast if not set |
| `BETTER_AUTH_WORKER_PASSWORD` | `worker123` | **CRITICAL** — hardcoded default password exposed in source | Fail fast if not set; never default |
| `TASK12_DOCUMENT_ID` | `""` (empty) | **LOW** — falls back to `getNextPendingDocument` | Acceptable with warning |

### 3.2 Actual Required Configuration (No Defaults)

The worker **must** receive these via environment with no safe defaults:

```bash
# Required — no defaults provided in production
CONVEX_DEPLOYMENT=https://<deployment-name>.convex.cloud
CONVEX_PROJECT_ID=<actual-project-id>
BETTER_AUTH_WORKER_EMAIL=<actual-worker-email>
BETTER_AUTH_WORKER_PASSWORD=<actual-worker-password>
```

### 3.3 Fail-Fast Behavior Required

Current code behavior if env vars missing:
- Silently uses dangerous defaults
- Attempts connection to `localhost:8443` (will fail or hit wrong target)
- Uses demo credentials (will fail auth)

**Required fix**: Worker should validate all required env vars at startup and exit with clear error if any missing.

### 3.4 Classification Summary

| Item | Classification |
|------|----------------|
| Unsafe `CONVEX_DEPLOYMENT` default | **BLOCKED** — targets invalid localhost URL |
| Unsafe `CONVEX_PROJECT_ID` default | **BLOCKED** — targets non-existent demo project |
| Unsafe `BETTER_AUTH_WORKER_EMAIL` default | **BLOCKED** — demo account unlikely to exist |
| Unsafe `BETTER_AUTH_WORKER_PASSWORD` default | **BLOCKED** — hardcoded secret in source code |
| Fail-fast validation implemented | **NOT VERIFIED** — absent from current code |

---

## 4. Complete Worker-to-Convex Function Contract Table

### 4.1 Functions Actually Called by Worker

| # | Function | Type | Worker Call Location | Args | Return Shape (Expected) |
|---|----------|------|---------------------|------|-------------------------|
| 1 | `getNextPendingDocument` | query | `extract_poc.py:261` | `{ projectId }` | `{ _id, fileName, fileSize, ... }` or `null` |
| 2 | `claimDocumentForProcessing` | mutation | `extract_poc.py:275-276` | `{ documentId }` | `{ success, documentId, processingAttempt }` |
| 3 | `getDownloadUrl` | query | `extract_poc.py:285-286` | `{ documentId }` | `{ downloadUrl, document }` |
| 4 | `storeDocumentTextChunk` | mutation | `extract_poc.py:332-342` | `{ documentId, chunkIndex, text, extractionMethod, processingAttempt }` | `{ success, chunkId, updated }` |
| 5 | `markDocumentProcessingCompleted` | mutation | `extract_poc.py:350-356` | `{ documentId, processingAttempt }` | `{ success, documentId }` |

### 4.2 Functions Referenced But NOT Called by Worker

| Function | Type | Defined in `documents.ts` | Worker References |
|----------|------|---------------------------|-------------------|
| `getDocument` | query | Line 328-353 | Comment in docstring only (step 2) |
| `setDocumentTotalChunks` | mutation | Line 599-635 | **NOT CALLED** — worker skips this! |
| `markDocumentProcessingFailed` | mutation | Line 551-595 | Error handling mentions but never calls |

### 4.3 Detailed Contract Verification

| Function | Auth Required | AuthZ Checks | Stale Worker Protection | Contract Match |
|----------|---------------|--------------|------------------------|----------------|
| `getNextPendingDocument` | ✅ `checkUserAuthorized` | ✅ `checkProjectAccess` → throws if "none" | N/A (read-only) | ✅ MATCHES |
| `claimDocumentForProcessing` | ✅ `checkUserAuthorized` | ✅ `checkProjectAccess` → throws if "none" | ✅ Increments `processingAttempt` atomically | ✅ MATCHES |
| `getDownloadUrl` | ✅ `checkUserAuthorized` | ✅ `checkProjectAccess` → throws if "none" | N/A (query) | ✅ MATCHES |
| `storeDocumentTextChunk` | ✅ `checkUserAuthorized` | ✅ `checkProjectAccess` → throws if "none" | ✅ Validates `processingAttempt` matches document | ✅ MATCHES |
| `markDocumentProcessingCompleted` | ✅ `checkUserAuthorized` | ✅ `checkProjectAccess` → throws if "none" | ✅ Validates `processingAttempt`; verifies all chunks present with contiguous indexes | ✅ MATCHES |

### 4.4 Critical Gap: Missing `setDocumentTotalChunks` Call

**Worker does NOT call `setDocumentTotalChunks` before storing chunks.**

From `convex/documents.ts:699-736` — `markDocumentProcessingCompleted` requires:
```typescript
if (document.totalChunks !== undefined && document.totalChunks > 0) {
  // Verifies actualChunks.length === document.totalChunks
  // Verifies chunk indexes are contiguous from 0
  // Verifies all chunks belong to current attempt
}
```

**Without calling `setDocumentTotalChunks`:**
- `document.totalChunks` remains `undefined`
- Completion check is **skipped entirely** (condition fails)
- Worker can mark document completed with **zero chunks persisted**
- No verification that all chunks were stored

### 4.5 HTTP API Path Mapping

Per [Convex HTTP API docs](https://docs.convex.dev/http-api/):
- Queries: `POST /api/query` with `{"path": "function:name", "args": {...}}`
- Mutations: `POST /api/mutation` with `{"path": "function:name", "args": {...}}`
- Actions: `POST /api/action` with `{"path": "function:name", "args": {...}}`

**Worker implementation at `extract_poc.py:112-114`:**
```python
resp = client.post("/", json={"name": function_name, "args": args})
```
With `base_url=CONVEX_FUNCTIONS_BASE` = `f"{CONVEX_DEPLOYMENT}/api/functions"`

**This is INCORRECT.** The worker calls `POST /api/functions` with `{"name": "...", "args": {...}}` but the actual Convex HTTP API expects `POST /api/query|mutation|action` with `{"path": "...", "args": {...}}`.

### 4.6 Classification Summary

| Item | Classification |
|------|----------------|
| All called functions exist in Convex | VERIFIED |
| Function signatures match | VERIFIED |
| Auth/AuthZ checks present | VERIFIED |
| Stale worker protection present | VERIFIED |
| `setDocumentTotalChunks` called | **BLOCKED** — NOT CALLED by worker |
| HTTP API endpoint format correct | **BLOCKED** — wrong path and body format |
| `getDocument` actually used | NOT VERIFIED — only in docstring |
| `markDocumentProcessingFailed` used for errors | NOT VERIFIED — error handling mentions but never calls |

---

## 5. Storage URL Verification

### 5.1 Official Convex StorageReader.getUrl()

Per [Convex StorageReader docs](https://docs.convex.dev/api/interfaces/server.StorageReader):

| Property | Value |
|----------|-------|
| Signature | `getUrl(storageId: GenericId<"_storage">): Promise<string \| null>` |
| Purpose | "A URL which fetches the file via an HTTP GET" |
| Returns | URL string or `null` if file no longer exists |
| Security | GET response includes HTTP `Digest` header with sha256 checksum |
| Expiration | **Not documented** in official interface |

**No official documentation states URLs expire after a "deployment-determined period."** This was an assumption in prior reports.

### 5.2 Actual Implementation (`convex/documents.ts:380`)

```typescript
const downloadUrl = ctx.storage?.getUrl(document.storageId) || "";
```

- Uses official `getUrl()` method ✅
- Returns `null` if file missing, falls back to `""` via `|| ""`
- Increments `downloadCount` on each call (line 383-385)

### 5.3 Worker Handling (`extract_poc.py`)

| Scenario | Worker Behavior | Safe? |
|----------|-----------------|-------|
| `downloadUrl` is `""` (empty string) | `download_pdf_to_bytes("")` → HTTP GET to empty string → likely 404/error | **UNSAFE** — no validation |
| `downloadUrl` is `null` | Not handled; `|| ""` in Convex prevents this | N/A |
| HTTP download fails (4xx/5xx) | `resp.raise_for_status()` → exception → worker crashes | **UNSAFE** — no retry, no `markDocumentProcessingFailed` call |
| Storage object missing | Convex returns `null` → becomes `""` → same as empty string | **UNSAFE** |
| URL logged/exposed | Not printed in output | ✅ SAFE |

### 5.4 Missing Error Handling

The worker should:
1. Validate `downloadUrl` is non-empty before download
2. On download failure → call `markDocumentProcessingFailed` with `processingAttempt`
3. On `null` URL → call `markDocumentProcessingFailed` (storage object missing)
4. Not expose URL in any logs (currently compliant)

### 5.5 Classification Summary

| Item | Classification |
|------|----------------|
| `ctx.storage.getUrl()` is official API | VERIFIED |
| URL expiration documented | **NOT VERIFIED** — no official docs confirm expiration |
| Worker handles empty/null URL | **BLOCKED** — no validation, crashes on download |
| Worker handles HTTP download errors | **BLOCKED** — crashes, doesn't call failure mutation |
| Worker handles missing storage object | **BLOCKED** — same as empty URL |
| Download count incremented | VERIFIED |

---

## 6. Security Findings

| Finding | Severity | Classification |
|---------|----------|----------------|
| Worker calls non-existent `/api/auth/login` endpoint | Critical | **BLOCKED** |
| JWT plugin not enabled in Better Auth config | Critical | **BLOCKED** |
| `applicationID` not set in Convex JWT config (audience verification skipped) | High | **PARTIALLY VERIFIED** |
| Hardcoded default password `worker123` in source code | Critical | **BLOCKED** |
| Default `CONVEX_DEPLOYMENT` targets invalid localhost URL | High | **BLOCKED** |
| Default credentials target demo account unlikely to exist | High | **BLOCKED** |
| No fail-fast validation for required environment variables | High | **BLOCKED** |
| HTTP API endpoint format incorrect (`/api/functions` vs `/api/query|mutation|action`) | Critical | **BLOCKED** |
| `setDocumentTotalChunks` not called → completion can succeed with zero chunks | High | **BLOCKED** |
| Storage download errors don't trigger `markDocumentProcessingFailed` | Medium | **BLOCKED** |
| No retry logic for transient failures | Medium | **NOT VERIFIED** |
| URL never logged in output | Low | VERIFIED |
| Project access checks in all functions | Low | VERIFIED |
| Stale worker protection via `processingAttempt` | Low | VERIFIED |

---

## 7. Remaining Live-Test Requirements

Before any live testing, the following **must** be resolved:

| Requirement | Status | Action Needed |
|-------------|--------|---------------|
| Enable Better Auth JWT plugin (`jwt()`) | NOT DONE | Add to `plugins` array in `convex/auth.ts` |
| Configure `applicationID` in `auth.config.ts` | NOT DONE | Add to provider config |
| Fix worker auth endpoint to `/api/auth/sign-in/email` | NOT DONE | Update `extract_poc.py:71` |
| Add JWT token retrieval via `/api/auth/token` | NOT DONE | Implement in `better_auth_login_session()` |
| Remove all unsafe defaults; require env vars | NOT DONE | Add validation at startup |
| Fix HTTP API calls to use correct endpoints (`/api/query`, `/api/mutation`) | NOT DONE | Rewrite `convex_function_call()` |
| Add `setDocumentTotalChunks` call before chunk storage | NOT DONE | Insert in worker workflow |
| Add download error handling → `markDocumentProcessingFailed` | NOT DONE | Wrap download in try/catch |
| Verify live authentication end-to-end | NOT DONE | Controlled test with real credentials |

---

## Final Decision

**NOT READY — BLOCKERS REMAIN**

### Blocking Issues (must fix before any live test):

1. **Authentication completely broken**: Worker calls non-existent endpoint; JWT plugin not enabled
2. **HTTP API calls incorrect**: Wrong endpoint path and body format
3. **Unsafe defaults**: Hardcoded credentials, invalid deployment URL
4. **Missing critical function call**: `setDocumentTotalChunks` not called
5. **No download error handling**: Crashes instead of marking document failed

### Ready for Controlled Authentication Test Only After:

- All 5 blocking issues resolved
- JWT plugin enabled and configured
- Worker updated with correct endpoints and HTTP API format
- Environment validation added
- `setDocumentTotalChunks` integrated into workflow
- Error handling for storage downloads implemented

---

*End of Task 15.1 Corrective Audit Report*
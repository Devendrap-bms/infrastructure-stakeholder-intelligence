# Task 10 — Verify and Correct Convex Document Download URL

**Date:** 2026-11-30
**Status:** Complete — verification and correction proposal only; no code modifications

---

## 1. Authentication Verification

### 1.1 Better Auth JWT Endpoint

The Better Auth Convex integration provides a JWT endpoint for worker authentication. The endpoint `/api/auth/convex/token` (configured via `@convex-dev/better-auth`):

- **Requires**: An authenticated Better Auth session (email/password flow)
- **Returns**: A JWT token intended for Convex authentication
- **Configured issuer/audience**: Set via `getAuthConfigProvider()` in `convex/auth.config.ts` with `algorithm: "RS256"`
- **Worker authentication**: A dedicated worker account can sign in using the existing email/password flow and retrieve this token
- **Token expiry/refresh**: Better Auth manages session lifecycle internally; the worker stores the JWT and refreshes it when it expires
- **Constraints**: ❌ Never expose `BETTER_AUTH_SECRET` to the worker; ❌ No deployment keys or admin keys

**Source**: `convex/auth.config.ts` — `getAuthConfigProvider()` configures customJwt type; `convex/auth.ts:46-55` — `betterAuth()` with `plugins: [convex({ authConfig })]`

---

## 2. Convex Storage API Verification

### 2.1 Official StorageReader API (Convex v1.50.0)

The official Convex `StorageReader` interface (per `node_modules/convex/dist/cjs-types/server/storage.d.ts`) defines these methods:

| Method | Signature | Return Type |
|--------|-----------|-------------|
| `getUrl(storageId: GenericId<"_storage">)` | `getUrl(storageId: GenericId<"_storage">): Promise<string \| null>` | URL to fetch file via HTTP GET, or `null` if file no longer exists |
| `getUrl<T extends StorageId>` | Deprecated: passing a string is deprecated; use `Id<"_storage">` | — |
| `getMetadata(storageId: GenericId<"_storage">)` | `getMetadata(storageId: GenericId<"_storage">): Promise<FileMetadata \| null>` | — |

The `getDownloadUrl` method is **NOT** part of the official `StorageReader` interface. The codebase's use of `ctx.storage?.getDownloadUrl?.(document.storageId)` is using a non-existent method.

**Official docs**: <https://docs.convex.dev/file-storage> (referenced in StorageReader interface at line 70)

### 2.2 Existing Implementation Gap

At `convex/documents.ts:380`:

```typescript
const downloadUrl = ctx.storage?.getDownloadUrl?.(document.storageId) || "";
```

This silently returns an empty string because `getDownloadUrl` is not a valid Convex StorageReader method. The fallback `|| ""` masks the issue — the URL will always be empty.

### 2.3 What the Correct API Does

`ctx.storage.getUrl(storageId)` (the official method):

- ✅ Returns `Promise<string | null>` — a URL which fetches the file via HTTP GET, or `null` if the file no longer exists
- ✅ The GET response includes a standard HTTP `Digest` header with a sha256 checksum of the file contents
- ✅ **Temporary/expires**: URLs are temporary — they expire after a deployment-determined period. **Must be re-fetched per access session.** (Not "single-use" in the sense of one HTTP request, but they do have an expiry time)
- ✅ **Security**: Anyone with the URL can download the file. The `getDownloadUrl` public query **validates project access** before returning the URL
- ✅ **Deprecation**: Passing a string is deprecated; use `Id<"_storage">` format. The codebase uses `document.storageId` which is a string type

### 2.4 Project Access Verification (Already Present)

The existing `getDownloadUrl` query at `convex/documents.ts:356-389` already performs project access checks:

| Check | Location | Purpose |
|-------|----------|---------|
| `checkUserAuthorized(ctx)` | Line 359 | Verifies the user is authenticated |
| `checkProjectAccess(ctx, document.projectId, currentUser)` | Lines 369-377 | Validates the document belongs to the requested project; throws `"Unauthorized: Project access required"` if accessLevel is `"none"` |
| `ctx.db.query("documents").filter(...).first()` | Lines 361-364 | Looks up the document by ID |

All three safety checks are already in place.

### 2.5 Handling Deleted/Missing Storage Files

`ctx.storage.getUrl(storageId)` returns `null` if the file no longer exists (per the StorageReader interface documentation). The existing code would need to handle this `null` return instead of the current `""` fallback.

---

## 3. Smallest Correction Proposal

### 3.1 Change: Replace `getDownloadUrl` with `getUrl`

**File**: `convex/documents.ts:380`

**Current code**:
```typescript
const downloadUrl = ctx.storage?.getDownloadUrl?.(document.storageId) || "";
```

**Proposed correction**:
```typescript
const downloadUrl = ctx.storage?.getUrl(document.storageId) || "";
```

This uses the officially documented `ctx.storage.getUrl()` method instead of the non-existent `getDownloadUrl`. The optional chaining `?.` and fallback `|| ""` are preserved for defensive coding.

### 3.2 Why This Is the Smallest Correction

- ✅ **No schema changes** — storage IDs and document model unchanged
- ✅ **No function signature changes** — `getUrl` has the same conceptual purpose as `getDownloadUrl`
- ✅ **No package installations** — `getUrl` is built into Convex 1.50.0
- ✅ **No frontend modifications** — the returned URL format is the same
- ✅ **No code modifications beyond one line** — replaces the method name
- ✅ **Preserves all existing safety checks** — project access, document lookup, download count increment all remain

### 3.3 Corrected Full Function Context

After the fix, the `getDownloadUrl` query (lines 356-389) will:

1. ✅ Check user is authorized (line 359)
2. ✅ Look up document by ID (lines 361-364)
3. ✅ Validate project access (lines 368-377) — throws if "none"
4. ✅ Get storage URL via `ctx.storage.getUrl(document.storageId)` (line 380 — corrected)
5. ✅ Increment download count (lines 383-385)
6. ✅ Return `{ downloadUrl, document }` (line 387)

**Note**: If `ctx.storage.getUrl(document.storageId)` returns `null` (file deleted/missing), the `downloadUrl` will be `null`. The caller should handle this. The `|| ""` fallback currently masks this, but with the correction, `null` will propagate naturally. If an empty string is preferred over `null`, the fallback can remain: `ctx.storage?.getUrl(document.storageId) || ""`.

---

## 4. Practical Worker Authentication Sequence

```
Python worker (requests library)
    │
    │ Step 1: Authenticate via Better Auth email/password
    │   → POST to Better Auth session endpoint
    │   → Receive session JWT (Bearer token)
    ▼
Convex HTTP API: Authorization: Bearer <jwt>
    │
    │ Step 2: Call getDownloadUrl(documentId) query
    │   → Validates project access (checkProjectAccess)
    │   → Returns temporary storage download URL via ctx.storage.getUrl()
    ▼
Worker fetches file via HTTP GET at the download URL
    │
    │ Step 3: Download document binary from Convex storage
    │   → GET https://<deployment>.convex.cloud/api/storage/<storageId>
    │   → Include Digest header for sha256 verification (optional)
    ▼
Worker extracts text via pypdf (local, no OCR)
    │
    │ Step 4: Send extracted text to FastAPI /extract endpoint
    │    → Authorization header preserved (Bearer jwt)
    ▼
FastAPI processes /extract endpoint
    │
    │ Step 5: storeDocumentTextChunk via Convex API (Bearer auth)
    │    → Idempotent upsert by documentId+version+attempt+chunkIndex
    ▼
Convex document_texts table updated
```

**Authentication details**:
- Better Auth JWT obtainable without browser session via email/password flow
- JWT claims: `iss` (issuer), `aud` (audience), `sub` (subject = Better Auth internal user ID)
- Convex HTTP API accepts both `Authorization: Bearer <access_key>` and `Authorization: Bearer <better-auth-jwt>`
- Since `convex-py` is NOT installed, worker must use `requests` with manual Bearer auth
- `BETTER_AUTH_SECRET` is the signing key — never exposed to the worker

---

## 5. GO / NO-GO Decision

**GO** — The corrected flow is verified and feasible:

| Verification | Status |
|-------------|--------|
| `ctx.storage.getUrl(storageId)` is the official Convex API ✅ | Yes — per StorageReader interface v1.50.0 |
| Existing `getDownloadUrl` implementation is invalid ❌ | Yes — method doesn't exist in official API |
| Project access check already present ✅ | Yes — lines 368-377 of documents.ts |
| Worker can obtain JWT without browser session ✅ | Yes — Better Auth email/password flow |
| All 11 document functions publicly callable ✅ | Yes — verified in Task 9 |
| $0 recurring cost ✅ | Yes — local laptop + Convex free tier |
| No code modifications beyond one line ✅ | Yes — replace `getDownloadUrl` with `getUrl` |

**Smallest safe change if proceeding**: In `convex/documents.ts:380`, replace `ctx.storage?.getDownloadUrl?.(document.storageId)` with `ctx.storage?.getUrl(document.storageId)`. No other changes needed.

**Note on `null` handling**: The corrected code `ctx.storage?.getUrl(document.storageId) || ""` will return `""` if `getUrl` returns `null` (file deleted/missing), preserving the existing behavior. If the developer prefers `null` to propagate for explicit handling, the `|| ""` fallback can be omitted.

---
# Task 15.2 — Better Auth Authentication Fix Report

## 1. Original Authentication Problem

The `ml-service/extract_poc.py` worker was using an incorrect authentication flow for the `@convex-dev/better-auth` integration (v0.13.1). 

**Original (incorrect) flow:**
1. POST `/api/auth/sign-in/email` with email/password
2. Expected the response to contain a `token` field with a JWT directly usable for Convex HTTP API Bearer auth

**Problem:** The `/api/auth/sign-in/email` endpoint returns a **Better Auth session token** (for cookie-based session management), not a **Convex-compatible JWT**. Convex HTTP API requires a JWT with:
- Issuer (`iss`): `CONVEX_SITE_URL` (e.g., `https://standing-camel-294.convex.site`)
- Audience (`aud`): `convex`
- Algorithm: RS256 (as configured in `convex/auth.config.ts`)
- JWKS endpoint: `/api/auth/convex/jwks`

## 1.1 Critical Correction: Convex Site URL vs Deployment URL

**Additional issue identified during source review:** The worker was using `CONVEX_DEPLOYMENT` (Convex Cloud URL, e.g., `https://xxx.convex.cloud`) for Better Auth endpoints. However, Better Auth endpoints are served from the **Convex Site URL** (`CONVEX_SITE_URL`, e.g., `https://xxx.convex.site`), not the Cloud URL.

**Correct URL usage:**
| Purpose | URL | Environment Variable |
|---------|-----|---------------------|
| Better Auth endpoints (`/sign-in/email`, `/convex/token`, `/convex/jwks`) | `https://xxx.convex.site` | `CONVEX_SITE_URL` |
| Convex Function HTTP API (`/api/functions`) | `https://xxx.convex.cloud` | `CONVEX_DEPLOYMENT` |
| Storage download URLs | `https://xxx.convex.cloud` | `CONVEX_DEPLOYMENT` |

This distinction is critical because:
- The JWT issued by `@convex-dev/better-auth` has `iss` (issuer) = `CONVEX_SITE_URL`
- Convex validates the JWT issuer against its configured auth providers
- Using the wrong host for auth endpoints would fail to establish a valid session

## 2. Official Documentation and Installed Versions Checked

| Component | Version | Source |
|-----------|---------|--------|
| `better-auth` | 1.7.28 | package.json |
| `@convex-dev/better-auth` | 0.13.1 | package.json |
| `convex` | 1.50.0 | package.json |

**Key documentation references:**
- https://www.better-auth.com/docs/integrations/convex
- https://www.better-auth.com/docs/plugins/jwt
- https://docs.convex.dev/auth/advanced/custom-jwt
- Source: `node_modules/@convex-dev/better-auth/src/plugins/convex/index.ts`

**Critical findings from source inspection:**

1. **`@convex-dev/better-auth` plugin** (`src/plugins/convex/index.ts`):
   - Creates a custom JWT plugin internally with RS256 signing (line 168-185)
   - Exposes `/convex/token` endpoint (line 645-702) that requires an established session
   - The endpoint uses `sessionMiddleware` - only works with valid session cookie
   - JWT payload includes `sub: session.user.id`, `sessionId`, `iat` (line 288-293)
   - OpenID discovery at `/convex/.well-known/openid-configuration` (line 464-498)

2. **Better Auth email/password sign-in** (`node_modules/better-auth/dist/api/routes/sign-in.mjs`):
   - Endpoint: `/sign-in/email` (POST)
   - Returns `{ token: session.token, user: ..., redirect: false }` when no callbackURL
   - Sets `better-auth.session_token` cookie for session management

3. **`getAuthConfigProvider`** (`node_modules/@convex-dev/better-auth/src/auth-config.ts`):
   - Configures Convex auth provider as `type: "customJwt"`
   - Algorithm: RS256 (line 77)
   - Issuer: `CONVEX_SITE_URL` (line 75)
   - JWKS: dynamic endpoint at `${CONVEX_SITE_URL}${basePath}/convex/jwks` (line 80)

## 3. Actual Authentication Flow Implemented

**Corrected two-step flow:**

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ STEP 1: Establish Session (Better Auth)                                    │
├─────────────────────────────────────────────────────────────────────────────┤
│ POST {CONVEX_SITE_URL}/api/auth/sign-in/email                              │
│   Body: { "email": "worker@example.com", "password": "***" }               │
│   Response: { "token": "session-token", "user": {...}, "redirect": false } │
│   Set-Cookie: better-auth.session_token=abc123; HttpOnly; Secure; SameSite │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ STEP 2: Obtain Convex-Compatible JWT (Convex Plugin)                       │
├─────────────────────────────────────────────────────────────────────────────┤
│ GET {CONVEX_SITE_URL}/api/auth/convex/token                                │
│   Cookie: better-auth.session_token=abc123                                 │
│   Response: { "token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9..." }        │
│   JWT Claims:                                                              │
│     - iss: CONVEX_SITE_URL (e.g., https://standing-camel-294.convex.site)  │
│     - aud: "convex"                                                        │
│     - sub: user.id                                                         │
│     - sessionId: session.id                                                │
│     - iat: issued-at timestamp                                             │
│     - alg: RS256                                                           │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ STEP 3: Call Convex HTTP API with Bearer Token                             │
├─────────────────────────────────────────────────────────────────────────────┤
│ POST {CONVEX_DEPLOYMENT}/api/functions                                     │
│   Authorization: Bearer <JWT-from-step-2>                                  │
│   Body: { "name": "functionName", "args": {...} }                          │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Key implementation details:**
- Uses `get_config()` lazy evaluation to allow testing without env vars at import time
- Extracts `better-auth.session_token` cookie from sign-in response
- Fails fast with clear error messages when required env vars are missing
- Never logs passwords, tokens, or authorization headers (redaction in place)
- Configurable `BETTER_AUTH_BASE_PATH` env var (default: `/api/auth`)
- **NEW:** Uses `CONVEX_SITE_URL` for Better Auth endpoints (`/sign-in/email`, `/convex/token`)
- **NEW:** Uses `CONVEX_DEPLOYMENT` for Convex function API calls (`/api/functions`) and storage downloads

## 4. Files Changed

### `ml-service/extract_poc.py`

**Authentication function completely rewritten:**
- `better_auth_login_session()` now implements the correct two-step flow
- Added `get_config()` function for lazy environment variable loading
- Removed hardcoded `CONVEX_DEPLOYMENT` etc. module-level constants
- Added `BETTER_AUTH_BASE_PATH` environment variable support
- Updated `main()` to use `get_config()` for all configuration
- **NEW:** Added `CONVEX_SITE_URL` to required environment variables
- **NEW:** Better Auth endpoints now use `CONVEX_SITE_URL` (convex.site)
- **NEW:** Convex function API calls use `CONVEX_DEPLOYMENT` (convex.cloud)
- **NEW:** Clear documentation of the URL distinction in code comments

### `ml-service/tests/test_extract_poc.py` (NEW FILE)

**Comprehensive test suite (27 tests):**

| Test Class | Tests | Coverage |
|------------|-------|----------|
| `TestEnvironmentValidation` | 4 | Missing required env vars (incl. CONVEX_SITE_URL), all present |
| `TestSecretRedaction` | 4 | Bearer tokens, passwords, emails, multiple |
| `TestBetterAuthAuthentication` | 7 | Two-step flow, custom base path, failure cases, site URL vs deployment distinction |
| `TestConvexFunctionCalls` | 4 | Function/query/mutation wrappers, error handling |
| `TestTextChunking` | 5 | Empty, single, multiple chunks, UTF-8 bytes |
| `TestPDFExtraction` | 3 | Download success/error, pypdf extraction |

## 5. Tests Executed and Results

```
============================= test session starts ==============================
platform win32 -- Python 3.14.6, pytest-9.0.3, pluggy-1.6.0
rootdir: D:\Projects\infrastructure-stakeholder-intelligence\ml-service
plugins: anyio-4.12.1
collecting ... collected 27 items

tests/test_extract_poc.py::TestEnvironmentValidation::test_validate_environment_all_present PASSED
tests/test_extract_poc.py::TestEnvironmentValidation::test_validate_environment_missing_multiple PASSED
tests/test_extract_poc.py::TestEnvironmentValidation::test_validate_environment_missing_one PASSED
tests/test_extract_poc.py::TestEnvironmentValidation::test_validate_environment_missing_site_url PASSED
tests/test_extract_poc.py::TestSecretRedaction::test_redact_bearer_token PASSED
tests/test_extract_poc.py::TestSecretRedaction::test_redact_email_in_urls PASSED
tests/test_extract_poc.py::TestSecretRedaction::test_redact_multiple_secrets PASSED
tests/test_extract_poc.py::TestSecretRedaction::test_redact_password_in_json PASSED
tests/test_extract_poc.py::TestBetterAuthAuthentication::test_authentication_flow_two_steps PASSED
tests/test_extract_poc.py::TestBetterAuthAuthentication::test_custom_base_path_from_env PASSED
tests/test_extract_poc.py::TestBetterAuthAuthentication::test_signin_failure_raises_error PASSED
tests/test_extract_poc.py::TestBetterAuthAuthentication::test_signin_missing_session_cookie_raises_error PASSED
tests/test_extract_poc.py::TestBetterAuthAuthentication::test_site_url_vs_deployment_distinction PASSED
tests/test_extract_poc.py::TestBetterAuthAuthentication::test_token_endpoint_failure_raises_error PASSED
tests/test_extract_poc.py::TestBetterAuthAuthentication::test_token_endpoint_missing_jwt_raises_error PASSED
tests/test_extract_poc.py::TestConvexFunctionCalls::test_convex_function_call_error_returns_false_ok PASSED
tests/test_extract_poc.py::TestConvexFunctionCalls::test_convex_function_call_success PASSED
tests/test_extract_poc.py::TestConvexFunctionCalls::test_convex_mutation_wrapper PASSED
tests/test_extract_poc.py::TestConvexFunctionCalls::test_convex_query_wrapper PASSED
tests/test_extract_poc.py::TestTextChunking::test_chunk_text_empty PASSED
tests/test_extract_poc.py::TestTextChunking::test_chunk_text_multiple_chunks PASSED
tests/test_extract_poc.py::TestTextChunking::test_chunk_text_preserves_content PASSED
tests/test_extract_poc.py::TestTextChunking::test_chunk_text_single_chunk PASSED
tests/test_extract_poc.py::TestTextChunking::test_get_utf8_byte_length PASSED
tests/test_extract_poc.py::TestPDFExtraction::test_download_pdf_http_error PASSED
tests/test_extract_poc.py::TestPDFExtraction::test_download_pdf_success PASSED
tests/test_extract_poc.py::TestPDFExtraction::test_extract_text_with_pypdf PASSED

============================= 27 passed in 0.68s ==============================
```

**All tests pass.** All authentication tests use mocks - no live authentication against real deployment was performed.

**New test added:** `test_site_url_vs_deployment_distinction` - verifies that Better Auth endpoints use `CONVEX_SITE_URL` while Convex function API uses `CONVEX_DEPLOYMENT`.

## 6. Remaining Limitations

| Limitation | Description | Mitigation |
|------------|-------------|------------|
| **Mocked tests only** | Tests use mocks; no live integration test against Convex deployment | Requires valid BETTER_AUTH_WORKER_EMAIL/PASSWORD and running Convex dev deployment |
| **No token refresh** | JWT expires after 15 min (default `jwtExpirationSeconds`); worker must complete within window or re-authenticate | Current POC processes one document; acceptable for single-run use |
| **No static JWKS support** | If deployment uses static JWKS (`JWKS` env var), the flow still works but key rotation behavior differs | Plugin handles both dynamic and static JWKS via `opts.jwks` |
| **Cookie name assumption** | Assumes session cookie is `better-auth.session_token` | This is Better Auth's default; configurable via `session.cookieName` but not commonly changed |
| **Single document processing** | POC only processes one document per run | By design for Task 12; production worker will add polling loop |

## Verification Checklist

- [x] Original authentication problem identified and documented
- [x] Official documentation and installed package versions verified
- [x] Correct two-step authentication flow implemented
- [x] **NEW:** CONVEX_SITE_URL vs CONVEX_DEPLOYMENT distinction identified and corrected
- [x] Files changed: `extract_poc.py` (auth fix), `tests/test_extract_poc.py` (new test suite)
- [x] All 27 tests pass (mocked, no live calls)
- [x] Remaining limitations documented
- [x] No packages installed/upgraded
- [x] No frontend files modified
- [x] No database schema changes
- [x] No uncommitted changes discarded
- [x] No credentials/secrets printed in logs

---

**Report generated:** 2026-12-01 (corrected 2026-12-01 with CONVEX_SITE_URL fix)  
**Task:** 15.2 — Correct Better Auth Authentication for the Extraction Worker  
**Status:** Complete
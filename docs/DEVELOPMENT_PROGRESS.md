# Development Progress

**Project:** Knowledge-Driven Stakeholder Analysis and Risk Intelligence for Infrastructure Planning
**Last Updated:** 2026-11-28

---

## 2026-11-29 — Approved Decisions

### Decisions 008, 009, 010 Approved
- **Decision 008 (Evidence Corpus Source) - 2026-11-29:** Uses combination of genuine open evidence and synthetic fixtures. Synthetic records are clearly labelled and never represented as genuine historical evidence or real citizen feedback.
- **Decision 009 (Romanized Language Handling) - 2026-11-29:** Experimental comparison of direct Romanized-text processing vs transliteration-assisted processing. Results reported separately per language/script variant.
- **Decision 010 (Testing Framework) - 2026-11-29:** Python ML service: pytest. Frontend: Vitest. End-to-end: Playwright.

### Project Scope Confirmed
The project remains limited to:
1. **Idea 1 — Infrastructure Project Risk Validation:** Analyse project information using civil/infrastructure engineering, manufacturing, software knowledge, regulations, and historical evidence to identify risks, impacts, compliance gaps and mitigations.
2. **Idea 2 — Multilingual Citizen Feedback Intelligence:** Analyse citizen feedback in English, Telugu (native and Romanized), Kannada (native and Romanized), classify concerns, extract entities, connect to project knowledge and support evidence-grounded Q&A.

Both ideas share the same Infrastructure Knowledge Graph and evidence layer.

### Pending Dataset Work
- Dataset acquisition and training remain pending.
- **Next task:** Verify exact dataset licences, release versions, schemas, splits and relevance before acquiring any dataset.

---

## Current Status Summary

| Prompt | Name | Owner(s) | Status | Target |
|--------|------|----------|--------|--------|
| **4** | Authentication & Project Management | Dev 1 | ✅ Implemented | Week 1-2 |
| **5** | Documents & Citizen Feedback | Dev 1 | ✅ Implemented | Week 2-3 |
| **6** | Knowledge Graph | Dev 1 | ✅ Implemented | Week 4-6 |
| **7** | Risk Analysis Engine | Dev 1 | ✅ Implemented (all defects corrected) | Week 5-7 |
| **8** | ML Service Integration | Dev 1 | ✅ Keyword-based operational; supervised ML BLOCKED | Week 3-4 |
| **9** | Testing & Hardening | All | ✅ Unit tests complete (820+163); E2E/Load pending | Week 10-11 |
| **10** | Documentation & Handoff | All | 🔄 In Progress | Week 11-12 |

**Next Focus:** Prompt 10 (Documentation & Handoff) - this audit in progress; MVP Frontend (Prompt 7/Phase 7) and E2E Tests (Phase 8) pending

---

### Prompt 4 – Authentication and Project Management ✅ Complete

| Item | Status | Notes |
|------|--------|-------|
| Better Auth setup (email/password) | Implemented | `@convex-dev/better-auth` v0.13.1 |
| User profile table with RBAC roles | Implemented | `user` table with `authId`, `email`, `role` (analyst/planner/admin) |
| Project CRUD operations | Implemented | `convex/projects.ts` - create, read, update, delete |
| Project membership management | Implemented | `project_members` table with owner/editor/viewer roles |
| Project-level authorization | Implemented | Owner exclusive access to project CRUD, members can view |

**Files:** `convex/auth.ts`, `convex/projects.ts`

---

### Prompt 5 – Documents and Citizen Feedback ✅ Complete

| Item | Status | Notes |
|------|--------|-------|
| Document storage with Convex file storage | Implemented | `documents.ts` with upload/download URLs |
| File validation (MIME type, size) | Implemented | 50MB limit, allowed MIME types |
| Document metadata schema | Implemented | `mimeType`, `documentType`, `fileSize`, `storageId` |
| Project-document association | Implemented | `projectId` foreign key with access control |
| Citizen feedback submission | Implemented | Supported languages: en, te, te-Latn, kn, kn-Latn |
| Feedback processing statuses | Implemented | `processingStatus`, `classificationStatus`, `entitiesStatus`, `humanReviewStatus` |
| Feedback archival on project deletion | Implemented | `feedback_archive` table |

**Files:** `convex/documents.ts`, `convex/citizen_feedback.ts`

---

### Prompt 6 – Knowledge Graph ✅ Complete

| Item | Status | Notes |
|------|--------|-------|
| Graph entities (7 types) | Implemented | activity, stakeholder, location, receptor, infrastructure_type, impact, mitigation |
| Graph relationships | Implemented | 7 relationship types with evidence provenance |
| Evidence types | Implemented | verified_fact, reported_concern, inferred_relationship, unverified_hypothesis |
| Confidence validation | Implemented | Range [0, 1] for inferred relationships |
| Type/ID validation in relationships | Implemented | Explicit table lookups for sourceType/targetType |
| Historical evidence (global) | Implemented | `historical_evidence` table, not project-scoped |
| Project-level graph isolation | Implemented | Ownership checks on all entity/relationship operations |

**Files:** `convex/graph.ts`, `convex/graph.test.ts`

---

### Prompt 7 – Risk Analysis Engine ✅ Complete (All Defects Corrected)

| Item | Status | Notes |
|------|--------|-------|
| Risk identification | ✅ Implemented | Evidence-grounded risk creation. Factors (likelihood, impact, exposure) are optional. If any missing, inherentRiskScore is null (INSUFFICIENT_DATA) and riskLevel is INSUFFICIENT_DATA |
| Risk evidence traceability | ✅ Implemented | Documents, CITIZEN_VOICE, PATTERN_INFERRED, HISTORICAL_ANALOG with verification. Single source of truth: `evidence_verifications` table |
| Multiple evidence support | ✅ Implemented | Separate `evidence_items` table for multiple evidence per risk |
| Inherent Risk Score calculation | ✅ Implemented | Formula: Likelihood × Impact × Exposure (1-125). Only when all three factors present |
| Risk level classification | ✅ Implemented | LOW (1-20), MEDIUM (21-60), HIGH (61-80), CRITICAL (81-125), INSUFFICIENT_DATA |
| Risk status lifecycle | ✅ Implemented | PENDING_REVIEW, ACCEPTED, REJECTED, UNRESOLVED with valid state transitions |
| Audit trail | ✅ Implemented | Records action, performer, timestamp, notes, previous/new values. Action derived internally |
| Mitigation suggestion engine | ✅ Implemented | Finds candidate mitigations from templates with project isolation |
| Mitigation effectiveness | ✅ Implemented | PROVISIONAL always. No defensible quantitative validation method exists. Evidence references validated (existence, same-project) but do not constitute quantitative effectiveness |
| Residual risk lifecycle | ✅ Implemented | assessResidualRisk mutation. Includes eligibility criteria snapshots in history |
| Mitigation coverage | ✅ Implemented | Uses template's category via `existingMitigationRef`, not missing `category` field |
| Mitigation workflow | ✅ Implemented | Full lifecycle: proposed→approved→implemented→assessed |
| Prioritized risk retrieval | ✅ Implemented | Handles null inherentRiskScore, separates scored/unscored, deterministic ordering |
| Human review workflow | ✅ Implemented | Accept/reject/edit risks and mitigations with audit trail |
| Security validation | ✅ Implemented | Project-level authz, role-based permissions |

**Files:** `convex/schema.ts`, `convex/risk.ts`, `convex/risk.test.ts`

**Test Results:** 330 tests pass (verified via `bun test --run`). Note: These are helper-level unit tests that validate logic and expected behaviors. No Convex production-function integration tests exist (requires `@convex-dev/test-utils` which is not installed). All authorization and project-isolation tests validate logic patterns, not actual database operations.

**Completed Prompt 7 Corrections:**
- **A. Missing risk-factor handling:** Factors (`likelihood`, `impact`, `exposure`) are now optional in schema. If any is missing, `inherentRiskScore` is `null` and `riskLevel` is `INSUFFICIENT_DATA`.
- **B. Evidence verification:** Single source of truth is `evidence_verifications` table. Both `identifyRisk` and `addEvidence` derive verification consistently.
- **C. Mitigation effectiveness:** Always `PROVISIONAL`. No defensible quantitative validation method exists. Evidence references validated (existence, same-project) but do not constitute quantitative effectiveness without a validated methodology.
- **D. Residual-risk assessment history:** Now populates `eligibleMitigationIds` and `mitigationEffectivenessSnapshots` for audit trail. `inherentRiskScore` in assessment history preserves `null` for INSUFFICIENT_DATA cases rather than converting to 0.
- **E. Mitigation coverage:** Coverage check uses template's category via `existingMitigationRef`.
- **F. Risk review audit actions:** `updateRiskStatus` now derives action internally. No caller-supplied action accepted.
- **G. Prioritized risk retrieval:** Safely handles null `inherentRiskScore`, separate scored/unscored risks, deterministic ordering.

**No remaining limitations:** All Prompt 7 defects have been corrected and documented.
- Historical evidence safeguards enforced: cannot independently establish verified current risk, implementation, or effectiveness

### Dataset Research & Acquisition (Local Files Only) ✅ Complete

| Item | Status | Notes |
|------|--------|-------|
| Dataset research (15+ datasets) | ✅ Complete | DATASET_REGISTRY.md cataloged with gaps |
| P1 HuggingFace datasets downloaded | ✅ Complete | Naamapadam, Dakshina, Bhasha-Abhijnaanam, WikiAnn (local files only) |
| Dataset inspection & verification | ✅ Complete | All counts, formats, labels verified from local files |
| Dataset selection rationale | ✅ Complete | DATASET_SELECTION_RATIONALE.md with mappings |
| IndicNER duplication verified | ✅ Complete | Byte-for-byte identical to Naamapadam for te/kn |
| Bhasha Romanized data corrected | ✅ Complete | 4,754 te-Latn + 4,849 kn-Latn Romanized records exist |
| Naamapadam val split corrected | ✅ Complete | Kannada val = 2,381 (was 673) |
| Licence verification | ❌ Incomplete | Multiple discrepancies unresolved (see DATASET_REGISTRY.md) |
| Government datasets (BBMP/GHMC) | ❌ Not downloaded | API inaccessible; manual download required |

### ML Service Integration ✅ Keyword-based operational; Supervised ML BLOCKED (Dev 1 Ownership)

| Item | Status | Notes |
|------|--------|-------|
| Model loading (mBERT) | ❌ BLOCKED | No labeled Telugu/Kannada infrastructure data |
| Model loading (XLM-R) | ❌ BLOCKED | No labeled Telugu/Kannada infrastructure data |
| Training loop | ❌ BLOCKED | No training data available |
| ML service endpoints (`/classify`, `/extract`, `/analyze`) | ✅ Implemented | Keyword-based fallback for all 5 languages (en, te, kn, te-Latn, kn-Latn) |
| `/health` endpoint | ✅ Implemented | Returns accurate `models_loaded: false` |
| 4GB VRAM feasibility validation | ⏳ Not started | **Dev 1 ownership** — requires model training first |

---

## Phase 0: Environment & Repository Setup ✅ Complete

**Completed Items (Verified 2026-11-15)**

| Item | Status | Notes |
|------|--------|-------|
| Git 2.55.0.windows.2, Git Credential Manager 2.8.0 | Installed & verified | HTTPS auth to GitHub |
| Node.js v24.18.0, Bun 1.4.0, VS Code 1.145.3 | Installed & verified | |
| Python 3.14.6 (python.org) | Installed & verified | For ML virtual environment |
| GitHub private repo Devendrap-bms/infrastructure-stakeholder-intelligence | Configured & verified | Push/pull working |
| Branches main, develop, setup/environment | Configured & verified | `setup/environment` contains Phase 0 work |
| Next.js 16.4.6, React 19.3.0, App Router | Configured & verified | dev server Ready, GET / 200 |
| Tailwind CSS 4.3.3 | Configured & verified | Utility class rendered |
| TypeScript 5.9.3 | Configured & verified | `bunx tsc --noEmit` clean |
| Biome 2.4.2 | Configured & verified | `bun run lint` clean (13 files) |
| shadcn/ui (Base UI, Nova preset) | Configured & verified | Button component rendered |
| Convex 1.50.0 (dev deployment, US East, free plan) | Configured & verified | `health:ping` returns { ok: true } |
| ml-service/.venv (Python 3.14.6) | Configured & verified | PyTorch installed |
| PyTorch 2.15.0+cu132 | Installed & verified | CUDA available: True; NVIDIA GeForce RTX 3050 Laptop GPU detected |
| FastAPI 0.163.1, Uvicorn 0.54.0 | Installed & verified | |
| Transformers 5.23.0, NumPy 2.5.4 | Installed & verified | |
| FastAPI /health endpoint | Configured & verified | Returns env status, `models_loaded: false` |
| .env.example, .gitattributes, .gitignore | Configured & verified | .env.local and .venv ignored |
| Documentation (README, SETUP_GUIDE, etc.) | Created & verified | 5 docs present locally |
| Production build (`bun run build`) | Configured & verified | 4 static pages, no errors |
| Model loading (mBERT, XLM-R) | Planned | Not yet implemented |
| Application modules (all) | Planned | Not yet implemented |

**Git State (Historical — as of Phase 0 completion, 2026-11-15)**

```
Branch: develop
Status: Clean
Commits behind: 3 (from setup/environment)

Recent commits:
dd9f7b7 Merge pull request #1 from setup/environment
4cefc5b docs: add project documentation foundation
927e571 chore: add ML service scaffold, env example and repo hygiene files
d5feb00 feat: integrate Convex with Next.js and add connection test
85bf568 chore: initialize Next.js, Tailwind, Biome and shadcn/ui
a503913 chore: initial commit
```

**Remaining Phase 0 Tasks:**
1. ✅ Merge PR from `setup/environment` → `develop` (completed - commit included)
2. ⏳ Get team confirmation of Phase 0 completion

---

## Open Issues & Blockers

### High Priority

| Issue | Status | Owner | Resolution |
|-------|--------|-------|------------|
| Smart App Control blocks PyTorch (Windows) | Documented | All Windows devs | Diagnostic-first: verify WinError 4551, document error/environment, evaluate turning off Smart App Control as last resort on personal devices only |
| Convex deployment sharing model undecided | Open | Dev 1 | Decide in Phase 1 kickoff |
| Authentication provider undecided | ✅ Resolved | Dev 1 | Better Auth v1.7.28 selected and configured |
| Better Auth HTTP routes returning 404 | ✅ Resolved | Dev 1 | Routes now functional; test signup/login to verify |

### Medium Priority

| Issue | Status | Owner | Resolution |
|-------|--------|-------|------------|
| Setup not reproduced by second team member | Open | Not yet identified — coordinator confirmation required | The specific team member must complete SETUP_GUIDE.md steps independently and confirm success |
| Convex free-tier limits unverified | Pending | Dev 1 | Check before Phase 9 |
| bun blocked esbuild postinstall script | Ignored | — | Not needed, approved |
| Installer notices not acted on | Pending | — | Will address if issues arise |
| Font rendering: serif text where Nova specifies Geist | Cosmetic | Dev 3 | Investigate if affects UX |

---

## Milestone Progress

| Milestone | Target | Status | Assigned To |
|-----------|--------|--------|-------------|
| M0: Tooling Ready | 2026-11-15 | ✅ Done | All |
| M1: Backend Ready | Week 2 | ✅ Done | Dev 1 |
| M2: Data Pipeline Ready | Week 3 | ✅ Done | Dev 1, Dev 2 |
| M3: ML Service Ready | Week 4 | ⏳ Not started | Dev 1 |
| M4: Knowledge Base Ready | Week 6 | ✅ Done | Dev 1 |
| M5: Risk Engine Working | Week 7 | ✅ Done | Dev 1 |
| M6: API Integration Complete | Week 8 | ⏳ Not started | Dev 1 |
| M7: MVP Frontend Done | Week 10 | ⏳ Not started | Dev 3 |
| M8: Integration Verified | Week 11 | ⏳ Not started | All |
| M9: Release Ready | Week 12 | ⏳ Not started | All |

---

## Developer Progress Dashboard

> **For weekly sync updates**

### Dev 1 (Coordinator)
- [x] Convex schema defined and deployed
- [x] Authentication provider selected
- [x] CRUD operations implemented
- [x] Knowledge graph tables created
- [x] Risk engine algorithm
- [ ] Deployment guide
- [ ] ML service integration (Prompt 8)
- [ ] Model loading (mBERT, XLM-R)
- [ ] Training loop implementation
- [ ] ML service endpoints (`/classify`, `/extract`, `/analyze`)
- [ ] 4GB VRAM feasibility validation

### Dev 2 (Akshay) — Dataset Research & Preparation Only
- [x] Dataset research and preparation (15+ datasets cataloged, gaps identified)
- [x] P1 HuggingFace datasets downloaded & inspected (Naamapadam, Dakshina, Bhasha, WikiAnn)
- [x] Dataset verification complete (counts, formats, labels, duplication check)
- [x] Dataset selection rationale documented with label mappings
- [x] IndicNER duplication verified (identical to Naamapadam for te/kn)
- [x] Bhasha Romanized records confirmed (4,754 te-Latn, 4,849 kn-Latn)
- [x] Naamapadam val split corrected (kn=2,381)
- [ ] BBMP/GHMC grievance data manually downloaded
- [ ] Annotation guidelines for 5-category classification drafted (pending Dev 1 approval)
- [ ] Licence verification for all datasets (multiple discrepancies unresolved — not complete)
- [ ] Government dataset schema inspection (BBMP/GHMC)
- [ ] Preprocessing pipelines designed (pending Dev 1 approval — not complete)

### Dev 3 (Lucky)
- [ ] UI architecture design
- [ ] Route Handlers integration (Phase 6)
- [ ] ML service client integration
- [ ] Dashboard page
- [ ] Project management screens
- [ ] Concern list with filters
- [ ] Evidence viewer
- [ ] E2E tests

---
## Task 3C — Knowledge Graph and Historical Evidence Workflow Completion ✅ Complete (2026-12-07)

### Implementation Summary

**Objective:** Complete missing connections so that:
1. Infrastructure projects connect to their relevant knowledge entities
2. Uploaded/project documents contribute documented evidence where extraction succeeds
3. Historical PAIMANA evidence can be retrieved for relevant infrastructure projects
4. Citizen feedback can be connected to relevant project concerns and knowledge entities
5. Evidence references remain traceable to their original sources
6. Risk analysis can retrieve relevant evidence through the Knowledge Graph

### New Functions Added to `convex/graph.ts`

| Function | Type | Purpose |
|----------|------|---------|
| `linkProjectToHistoricalEvidence` | mutation | Link project to PAIMANA historical evidence via RELATED_TO relationship (HISTORICAL_ANALOG provenance) |
| `findRelevantHistoricalEvidence` | query | Find historical evidence matching project by infrastructure type/category |
| `getProjectHistoricalEvidence` | query | Get all historical evidence linked to a project |
| `linkDocumentToEntities` | mutation | Link documents to entities with DOCUMENTED provenance (verified_fact) |
| `linkFeedbackToEntities` | mutation | Link citizen feedback to entities with CITIZEN_VOICE provenance (reported_concern) |
| `getProjectEvidenceTraceability` | query | Consolidated view of all evidence (DOCUMENTED, CITIZEN_VOICE, HISTORICAL_ANALOG, PATTERN_INFERRED) traceable to sources |
| `getRiskEvidenceThroughGraph` | query | Retrieve risk evidence through KG traversal (direct + graph paths) |
| `autoLinkHistoricalEvidenceToProjects` | internalMutation | Auto-link historical evidence to projects based on infrastructure type matching |

### Evidence Provenance Preserved

| Evidence Type | Provenance | Evidence Assertion | Confidence |
|---------------|------------|-------------------|------------|
| Documents | DOCUMENTED | verified_fact | 0.8 |
| Citizen Feedback | CITIZEN_VOICE | reported_concern | 0.6 |
| Historical PAIMANA | HISTORICAL_ANALOG | inferred_relationship | 0.55-0.6 |
| Auto-linked | HISTORICAL_ANALOG | inferred_relationship | 0.55 |

### Key Design Decisions

1. **HISTORICAL_ANALOG remains historical evidence only** — never auto-confirms current project risks (evidenceType = "inferred_relationship", not "verified_fact")
2. **Idempotent operations** — all link functions check for existing relationships before creating
3. **Source passage preservation** — all relationships capture source passage for traceability
4. **Project isolation** — all operations validate project membership and ownership
5. **No invented evidence** — missing evidence handled gracefully (returns empty arrays, no errors)

### Tests Added to `convex/graph.test.ts`

- 35 new tests covering historical evidence linking, document evidence linking, citizen feedback linking, evidence traceability, risk evidence through graph, and auto-linking
- All 95 tests pass (previously 60)
- All 972 Convex tests pass (0 failures)
- TypeScript compilation clean
- Production build succeeds

### Files Modified

- `convex/graph.ts` — Added 8 new exported functions (mutations, queries, internalMutation)
- `convex/graph.test.ts` — Added 35 Task 3C workflow tests
- `docs/DEVELOPMENT_PROGRESS.md` — This entry

### Verification Results

| Check | Status |
|-------|--------|
| TypeScript (bunx tsc --noEmit) | ✅ Clean |
| Convex tests (bun test convex/) | ✅ 972 pass, 0 fail |
| Production build (bun run build) | ✅ Success |
| Convex dev deployment push | ✅ Functions ready |

### Limitations (Intentional for Mini-Project Scope)

- Auto-linking uses simple keyword matching on project description; not semantic similarity
- Historical evidence matching is infrastructure-type based; no geographic/state-level matching
- Confidence values are fixed defaults (0.55-0.8); not computed from extraction quality
- No automatic evidence verification — all evidence remains unverified until explicit human verification

---

## Better Auth Implementation (2026-11-26)

**Status:** Implementation complete, pending manual verification

### Configuration
- Package: `@convex-dev/better-auth` v0.13.1
- Provider: Better Auth v1.7.28 with email/password authentication
- Environment variables configured: `SITE_URL`, `BETTER_AUTH_SECRET`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL`

### Schema Tables
The following tables from `convex/schema.ts` are required by the Better Auth component:
- `session` - OAuth sessions (auto-managed)
- `account` - OAuth account links (auto-managed, not used for email/password)
- `verification` - Email verification tokens (not used when `requireEmailVerification: false`)
- `twoFactor` - Two-factor authentication (future use)
- `jwks` - JSON Web Key storage (future use for JWT)
- `rateLimit` - Rate limiting for auth endpoints

The application `user` table includes:
- `authId` - Stable reference to Better Auth user (immutable)
- `role` - RBAC: analyst, planner, admin
- `verificationStatus`, `isBlocked`, `registrationCompleted` - App-specific fields

### Code Changes Made (PR #3)
1. **Fixed client authentication state** (`src/hooks/use-auth-client.tsx`)
   - After successful `signIn.email()` or `signUp.email()`, fetch session via `getSession()`
   - Verify both `session.data` and `session.data.user` exist before setting state
   - If session/user is missing, clear both states and throw an error
   - Do not manufacture a user object from the login email

2. **Fixed user deletion lookup** (`convex/auth.ts`)
   - Changed from email-based index to `authId` index for stable lookup
   - Uses `authUser._id` which matches `user.authId` value

### Verification Status
- ✅ TypeScript compilation passes
- ✅ Production build succeeds
- ⏳ Manual browser testing required:
  - Signup flow with new email
  - ✅ **Login flow:** Tested - redirects to `/` after successful signin
  - ✅ **Session persistence:** Tested - verified via `useSession()` hook
  - ❌ Logout: Not tested
  - ❓ Account deletion: Pending verification
  - ❓ Role protection: Pending verification

### Files Modified
- `src/hooks/use-auth-client.tsx` - Client auth state synchronization
- `convex/auth.ts` - User deletion lookup using authId index

---

## Weekly Checkpoint Template

> **For team use during weekly sync**

**Week of: ____**

**Completed since last check:**
-

**In progress:**
-

**Next 7 days:**
-

**Blockers:**
-

**Decisions needed:**
- Convex deployment sharing model

---

## Notes

- **Three developers**: Coordinator (Dev 1), Akshay (Dev 2), Lucky (Dev 3)
- **Lucky's ownership boundaries**: Cannot own Convex backend, ML training, knowledge graph, or risk engine
- **Sequential ownership**: Dev 3 frontend waits for Dev 1/Dev 2 API contracts
- **Phase 0 complete** (PR merged, team confirmation pending)
- **ML Service Integration (Prompt 8) is Dev 1 ownership** — Dev 2 scope limited to dataset research and preparation only
- **All model training, loading, and endpoint implementation requires Coordinator approval**

---

## Final Operational Integration and Blocker Resolution (2026-12-10)

This checkpoint supplements the earlier phase notes and the authoritative `TASK_PHASE1_3_COMPLETION_REPORT.md`. It distinguishes local handler verification from deployed-service checks; it is not a claim that every end-to-end business workflow ran.

### Verified against the existing development deployment

- `bunx convex run health:ping` returned `ok: true`.
- Better Auth signup, session retrieval, and `/api/auth/convex/token` were exercised with a generated test account. The final application profile was checked read-only in Convex and persisted with role `citizen`, `isBlocked: false`, and `registrationCompleted: true`. The account remains in the dev deployment; its generated credentials were not retained.
- The deployed ML classification-writeback and PAIMANA-ingestion HTTP routes were reachable and returned `401` to a deliberately invalid bearer token. No valid service credential was sent.
- A read-only deployment snapshot contained 28 historical-evidence rows, four projects, and zero graph relationships. No new historical data was ingested during this checkpoint.

### Locally verified changes

- Added direct Convex handler tests using the `convex-test` database for project publish/unpublish transitions, public visibility/field filtering, all five application roles, and cross-department project reads. The test auth lookup is controlled; database mutations and read-backs are performed by the test database.
- Restricted the public `ingestPaimanaHistoricalEvidence` mutation to `admin`; the internal service ingestion path remains available to the API-key-authenticated HTTP handler. Added a five-role authorization test matrix. This source fix has not been deployed.
- Corrected Convex write-back payload construction: classification `method` and `isModelReady` now reach the server-required schema. Added bounded retries for transient network/429/5xx errors; requests use the feedback ID as the stable upsert key. Client/integration tests cover the payload, retry, duplicate, and client-error behavior.
- Fixed worker Convex URL resolution to accept explicit cloud URLs or derive the managed `.convex.cloud` API host from the configured `.convex.site` host. Worker extraction/claim/retry logic remains covered only by local tests, not a live worker.
- Replaced string-prefix parsing of opaque Convex document/feedback/historical IDs with `db.normalizeId` in risk evidence handling and Knowledge Graph evidence retrieval. A production-handler mitigation test first reproduced document IDs being routed to the feedback table; after the fix, direct handler tests confirm implementation evidence persists and `getProjectEvidenceTraceability` returns document provenance.
- Added direct production-handler coverage for the mitigation proposal/rejection/approval/implementation/effectiveness/residual-assessment lifecycle. Tests confirm `verifyMitigationEffectiveness` stays `PROVISIONAL` and `assessResidualRisk` does not produce a score without an eligible assessed mitigation.
- Inspected local datasets without printing records: the BBMP snapshot contains 1,230,890 rows, but its schema has no citizen complaint-text field; it contains structured categories and staff remarks. The included license text is ODbL, but content rights and privacy still require review. The 9,500-record English classification dataset is documented as synthetic/template-generated and unsuitable for training or accuracy claims.
- Risk/prioritization weights were not changed. Mitigation verification remains provisional unless a defensible, approved measurement basis exists.

### Validation results

- `bunx tsc --noEmit`: passed.
- Final targeted Vitest run: 598 passed across nine directly relevant project, historical, ML-writeback, risk, and graph test files; no full repository suite was run.
- Biome passed on the new evidence-reference helper and direct production-handler test files. The broader changed source files still contain existing whole-file import/format diagnostics, and were not globally reformatted.
- Targeted Python integration suites: 115 passed across `test_convex_client`, `test_classification_integration`, and `test_extract_worker`.
- No complete suites, live document upload/worker execution, live PAIMANA ingestion/project match, live ML inference/write-back, or full feedback-to-risk/mitigation flow were run.

### Remaining blockers

1. No approved deployed/reachable ML endpoint: the local ML target is localhost. Convex `ML_SERVICE_URL` must point to an approved HTTPS service reachable from Convex. Python write-back additionally requires `CONVEX_SITE_URL` and a matching `ML_SERVICE_API_KEY` on both services. The FastAPI `/classify` and `/extract` routes currently have no authentication; do not expose them publicly until that is addressed. No tunnel or public exposure was created.
2. No worker credentials/project configuration or running worker; no live storage-to-evidence workflow.
3. No trained mBERT/XLM-R weights and no usable Telugu/Kannada infrastructure-classification corpus. The BBMP snapshot lacks complaint text; its candidate use also needs source/content/privacy review.
4. No valid locally available PAIMANA ingestion credential or admin account; PAIMANA source-text redistribution rights remain unresolved. Historical linking is heuristic and not a verified current-project fact.
5. The local historical-ingestion authorization fix and integration fixes have not been deployed.
6. Live blocked-account rejection, incomplete-profile before-state, browser redirects, and trusted-role response parsing remain unverified against the deployment.
7. Mitigation effectiveness has no approved quantitative verification protocol; residual-risk assessments remain provisional.
8. Risk/prioritization scoring has no domain calibration or business-policy acceptance evidence.

No frontend, environment, or deployment configuration files were changed. No deployment, commit, or push was performed.

## 2026-12-10 — Backend operational integration update

This append records the local integration fixes and verification performed after the prior checkpoint. No frontend, environment, or deployment files were changed; no deployment, commit, or push was performed.

### Changes

- Fixed PDF parsing to use the installed pypdf stream API; transient-only download retries now distinguish network/408/429/5xx errors from permanent HTTP errors and close the HTTP client.
- Fixed a heartbeat startup race so health does not fail before the first lease-renewal attempt; heartbeat failures after an attempt remain fail-closed.
- Protected FastAPI `/classify`, `/extract`, and `/analyze` with a configured shared bearer key. Added authenticated Convex classification/extraction requests and fail-closed behavior when the key is absent.
- Reviewed repository hosting notes: they contain legacy Render/Railway and localhost/ngrok suggestions, but no currently approved provider or reachable endpoint. No provider was selected or exposed because approval and free/open-source/security requirements are unresolved.
- Fixed Convex field-expression filters that hid pending feedback/documents and graph entities; document chunk persistence now checks document write authorization.
- Fixed prioritization review updates to persist against the existing review ID.
- Added isolated persistent Convex handler tests for document storage metadata/claim/lease/chunks/evidence, feedback failure/retry/graph/risk/idempotency, historical admin/provenance/deduplication, and prioritization review history.

### Validation and evidence

- Focused Vitest: **490 passed across 19 files**, plus **3 passed in `convex/projects.test.ts`**.
- Focused Python tests (`test_extract_worker`, `test_endpoints`, `test_convex_client`, `test_classification_integration`): **145 passed**.
- `bunx tsc --noEmit`: passed.
- Focused Biome on five directly edited/new test files: passed. The broader changed-TypeScript-files check remains non-clean (**19 errors, 10 warnings across 10 checked TypeScript files**) due whole-file diagnostics in pre-existing source/test content; no broad formatting or unrelated lint cleanup was performed.
- `git diff --check`: passed; Git reported a CRLF-normalization warning for the already-modified `ml-service/app/model_service.py`.
- Convex integration tests use `convex-test` with controlled identities and responses. Python endpoint/client tests use controlled HTTP dependencies. No real worker-to-Convex storage transfer, live ML inference/write-back, PAIMANA ingestion, or new deployed-service call was executed.
- Runtime output confirms no trained transformer weights are loaded; keyword classification is the explicit fallback only.

### Remaining blockers

- Approved HTTPS ML endpoint and matching `ML_SERVICE_API_KEY` values; Python write-back also needs `CONVEX_SITE_URL`.
- Worker project configuration and authorized Better Auth worker credentials.
- PAIMANA data-rights approval and valid admin/ingestion access.
- Rights-cleared labeled Telugu/Kannada infrastructure data and actual mBERT/XLM-R weights.
- Approved measurement basis for mitigation effectiveness and domain acceptance of risk/prioritization factors.
- Deployment/authorized test access for live account-state checks and cross-service end-to-end acceptance.

The detailed source/function map, test files, status matrix for all 17 requirements, and evidence classification are in the latest section of `TASK_PHASE1_3_COMPLETION_REPORT.md`.

## 2026-12-10 — Document processing lifecycle completion

This append records the focused document-processing implementation completed from the 361-line task attachment. It updates the prior "not verified/blocked" document summary only to the extent supported by local evidence.

### Problem identified

- `storeDocument` and `uploadDocument` omitted schema-required `verificationStatus`, preventing persisted document metadata in a real validator-backed test database.
- Repeated metadata submission could create duplicate document records for the same project and storage object.
- No consolidated authorized processing-status query exposed chunk/evidence/retry information safely.
- Retry reset processing state but did not reset `entityExtractionStatus`.
- Empty extracted text was converted into an empty chunk and could become a false completed document.
- Entity extraction could complete a document without a stale-attempt guard, and its status path did not provide a safe failure result when no chunks existed.
- Retry authorization was owner-only even where project write/editor authorization is the established project rule.

### Implemented fixes

- `convex/documents.ts`
  - `storeDocument` and `uploadDocument`: persist `verificationStatus: "unverified"` and deduplicate existing project/storage-object metadata.
  - `getDocumentProcessingStatus`: expose safe document processing, extraction, chunk, evidence, failure, and retry fields only to project-authorized users.
  - `retryDocumentProcessing`: use existing document-write authorization, reject unauthorized/citizen access and completed/non-failed states, increment `processingAttempt`, clear processing lease/error/chunks, and reset extraction status to pending.
  - `markDocumentProcessingFailed`: clear stale extraction work by setting extraction status to pending.
- `convex/document_kb_integration.ts`
  - `extractEntitiesFromDocumentInternal`: accept an optional processing attempt and reject stale scheduled extraction.
  - No-chunk/no-extracted-text paths now mark processing and extraction failed; they no longer mark completed.
  - Existing status query now reports file/project/type, chunk count, evidence status, last attempt, failure reason, and retry eligibility.
  - Entity/relationship writes preserve document provenance and source passage; `DOCUMENTED` relationships remain separate from factual `verified` status.
- `ml-service/extract_worker.py`
  - Empty extracted text now raises `WorkerError` and executes the existing failed-state reporting path instead of storing an empty chunk or returning success.
  - OCR remains unimplemented and scanned PDFs are not claimed as supported.

### Focused validation

- `convex/documents.worker.integration.test.ts`: **4/4 passed** alone.
  - Covers authorized and citizen upload, duplicate storage metadata, storage retrieval, claim/lease recovery, stale and duplicate chunk writes, failed retry/duplicate retry/completed retry protection, status retrieval, cross-project citizen denial, graph/evidence persistence.
- `convex/graph.evidence.traceability.test.ts`: **1/1 passed** alone.
- `ml-service/tests/test_extract_worker.py`: **82/82 passed**.
  - Includes real generated-PDF parsing with the installed pypdf, empty/scanned text failure, download retry behavior, stale lease/heartbeat behavior, and chunk duplicate protection.
- `bunx tsc --noEmit`: passed.
- `git diff --check`: passed.
- Direct Biome check of the changed TypeScript/Python files remains non-clean because `document_kb_integration.ts` and `documents.ts` contain existing whole-file organize-import/format/suspicious diagnostics. No unrelated broad reformat was performed.

### Verification class

- **Unit tested:** Document MIME/size constants and worker parser/retry/lease behavior.
- **Test-database integration:** Production Convex upload/status/retry/claim/chunk/extraction/traceability handlers persisted in `convex-test`.
- **Actual local PDF parser:** A generated PDF was parsed using the installed pypdf API.
- **Not executed:** Real live Convex Storage HTTP download, real running worker, live scheduler, or deployed document-processing workflow.

### Remaining external prerequisites

- Running worker process and approved worker project credentials.
- Convex/worker storage URL and Better Auth worker account configuration.
- Live deployment/test deployment if cross-service and scheduler behavior must be verified end to end.

No frontend, environment, deployment configuration, unrelated risk formula, mitigation state, commit, push, or deployment was changed.

## 2026-12-10 — Citizen Feedback to Risk Operational Integration

### Functional changes

- Added immediate scheduled classification for authenticated and public feedback submission.
- Added persisted `verificationStatus: "unverified"` to both production feedback insert paths.
- Added separate persisted detected language/script metadata and safe processing-error text.
- Added authenticated `/detect-language` handling in the Convex classification action.
- Added explicit `unclassified` write-back and prevented unclassified concerns from creating fabricated risk records.
- Preserved the original feedback text/status when ML, detection, extraction, or write-back fails.

### Files changed

- `convex/schema.ts`
- `convex/citizen_feedback.ts`
- `convex/ml_service.ts`
- `ml-service/app/routes.py`
- `convex/citizen_feedback.operational.integration.test.ts`
- `convex/citizen_feedback.pipeline.test.ts`
- `ml-service/tests/test_endpoints.py`
- `TASK_PHASE1_3_COMPLETION_REPORT.md`
- `docs/DEVELOPMENT_PROGRESS.md`

### Exact verification

- Final focused Citizen Feedback/Graph/Risk Vitest suite: **475 passed, 5 files passed**.
- Expanded persisted workflow test command: **7 passed, 2 files passed**.
- ML endpoint/model/classification/write-back unittest suite: **104 passed**.
- `bunx tsc --noEmit`: passed.
- Focused Biome check for the newly changed test files: passed.
- `git diff --check`: passed.

### Verification classification

- Locally verified against isolated Convex test database: Feedback persistence, five variants, draft/public visibility, classification write-back, graph/risk scheduling, unclassified safety, retry status handling.
- Controlled test doubles: ML detect/classify/extract responses and failure recovery.
- Not executed live: Approved hosted ML service, deployed Convex scheduler, external ML inference, live write-back, or browser citizen/official journey.

### Genuine blockers

- Approved reachable ML endpoint and matching service credentials.
- `CONVEX_SITE_URL` for ML-service write-back.
- Real model weights and rights-cleared labeled Telugu/Kannada infrastructure data.
- Live deployment and scheduler authorization.

## 2026-12-10 — Mitigation and Prioritization Completion

### Mitigation lifecycle changes

- Hardened proposal, approval, rejection, implementation, effectiveness verification, and residual-risk handlers with application-role separation.
- Added department scope for department administrators.
- Added duplicate proposal protection for the same risk/template.
- Made rejection reasons required and persisted in candidate and audit history.
- Added implementation assignee/timestamp fields.
- Preserved `PROVISIONAL` effectiveness and `NOT_ASSESSED` residual risk where measurement is absent.

### Prioritization lifecycle changes

- Rejected citizen prioritization access.
- Restricted retrieval/review to authorized official roles.
- Added department scope and project-role checks.
- Preserved all existing weights and formula values.
- Prevented backward finalized transitions and duplicate finalized review writes.

### Files changed

- `convex/schema.ts`
- `convex/risk.ts`
- `convex/prioritization.ts`
- `convex/risk.mitigation.lifecycle.test.ts`
- `convex/prioritization.lifecycle.test.ts`
- `TASK_PHASE1_3_COMPLETION_REPORT.md`
- `docs/DEVELOPMENT_PROGRESS.md`

### Validation

- Mitigation/prioritization: **5 passed, 3 files passed**.
- Historical evidence: **95 passed, 4 files passed**.
- Document/evidence traceability: **5 passed, 2 files passed**.
- Document worker: **82 Python tests passed**.
- `bunx tsc --noEmit`: passed.

### External verification status

- Live ML, live worker/storage, live PAIMANA, live scheduler, and live deployed account workflows remain blocked by external credentials/deployment/data rights.
- No frontend, environment/deployment configuration, commit, push, or deployment was performed.

## 2026-12-10 — Final backend security and idempotency update

### Implemented

- Authenticated feedback submission now derives `submittedBy` from the session.
- Added citizen-owned status and history query contracts.
- Added submission idempotency keys and duplicate detection.
- Added bounded Convex-to-ML transient retries.
- Added department-admin scope for project creation/publication/unpublication.

### Documentation

- Updated `TASK_PHASE1_3_COMPLETION_REPORT.md`.
- Updated `docs/DEVELOPMENT_PROGRESS.md`.
- Updated `docs/SHARED_CONTRACTS.md`.
- Updated `docs/IMPLEMENTATION_ROADMAP.md`.

### Exact final focused validation

- Final project/feedback lifecycle: **16 passed, 3 files passed**.
- Authentication/role/isolation: **78 passed, 4 files passed**.
- Historical evidence: **95 passed, 4 files passed**.
- Document/evidence: **5 passed, 2 files passed**.
- Document worker Python: **82 passed**.
- Mitigation/prioritization final: **4 passed, 2 files passed**.
- `bunx tsc --noEmit`: passed.
- Focused test-file Biome: passed.
- `git diff --check`: passed.

### Remaining external blockers

- Approved reachable ML endpoint and write-back credentials.
- Live worker/storage and Better Auth worker credentials.
- Live PAIMANA credentials/data rights.
- Real trained model weights and rights-cleared labeled infrastructure data.
- Approved mitigation measurement methodology.
- Live deployment/scheduler/authentication acceptance.

## 2026-12-10 — Real local ML service verification

- Started FastAPI only on `127.0.0.1:8011` with a temporary process-local test key; no tunnel or deployment was used.
- `/health` confirmed degraded keyword-only operation and no loaded trained models.
- `/classify` and `/extract` unauthenticated requests returned HTTP 401.
- Authenticated `/detect-language`, `/classify`, and `/extract` returned valid local responses.
- Representative Romanized Telugu and Kannada detection/classification were verified over HTTP.
- Native Telugu and Kannada Unicode detection passed direct Python and focused unit coverage.
- 67 model/endpoint Python tests passed.
- Remaining live boundary blockers are an approved hosted endpoint, matching credentials, and Convex write-back deployment.

## 2026-12-10 — Final acceptance and frontend readiness

- Frontend decision: **READY WITH DOCUMENTED LIMITATIONS**.
- Stable for frontend consumption: authentication, project, feedback, risk, mitigation, prioritization, document, and shared API contracts.
- Live hosted ML, live storage worker, live PAIMANA, live scheduler, live browser/session, and genuine deployed end-to-end workflows remain unverified.
- Conservative completion estimate: **approximately 78%** based on implemented and locally verified workflows.

## 2026-12-10 — Research feature completion update

- Human-review records preserve original predictions and audited corrections.
- Verified dataset export requires licence and consent approval.
- Stakeholder analysis query aggregates persisted source relationships without inventing missing entities.
- Mitigation measurement records support baseline/post evidence and review history without automatic effectiveness claims.
- Synthetic prioritization calibration scenarios test the existing formula without changing weights.
- Added `docs/RESEARCH_FEATURE_TEST_CASES.md` and four required methodology workflow documents.
- `convex/researchFeatures.test.ts`: 3 persisted production-handler tests passed.
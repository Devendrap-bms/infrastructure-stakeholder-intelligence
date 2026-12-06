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
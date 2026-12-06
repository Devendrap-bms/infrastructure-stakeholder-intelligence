# Project Incomplete Work Register

**Project:** Knowledge-Driven Stakeholder Analysis and Risk Intelligence for Infrastructure Planning
**Last Updated:** 2026-12-06 (Execution Task 7 — Historical Evidence and Risk Mitigation Integration)
**Purpose:** Consolidated tracking of all unfinished, partially completed, blocked, and unverified work

---

## A. Document Purpose

This file tracks unfinished project requirements and implementation tasks identified during audit. It serves as a central reference for understanding the project's actual state.

**Clarifications:**
- This is a **tracking document**, not an implementation specification
- Existing completed work is not repeated here
- Tasks must be marked complete only after implementation and appropriate verification
- The `IMPLEMENTATION_ROADMAP.md` remains the authoritative source for phase definitions
- **Verified Audit (2026-12-03):** Verified Task 15.14 implementation and repository consistency.

---

## B. Current Project Progress

### Implemented

| Component | Status | Implementation Evidence |
|-----------|--------|------------------------|
| Environment Setup (Phase 0) | ✅ COMPLETED | Git, Node, Bun, Python, Convex, Tailwind all verified |
| Core Backend Foundation (Phase 1) | ✅ IMPLEMENTED | `convex/schema.ts`, `convex/auth.ts`, `convex/projects.ts`, `convex/documents.ts`, `convex/citizen_feedback.ts` |
| Data Ingestion (Phase 2) | ✅ IMPLEMENTED | `documents.ts`, `citizen_feedback.ts` with full CRUD operations |
| Knowledge Graph (Phase 4) | ✅ IMPLEMENTED | 7 entity types, 7 relationship types, 4 evidence types in schema |
| Risk Engine (Prompt 7/Phase 5) | ✅ IMPLEMENTED | `convex/risk.ts` with risk identification, scoring, mitigations functional |
| Document-to-Risk Automation (Task 15.14) | ✅ VERIFIED | `convex/documents.ts:746-750` schedules `riskInternal.generateRiskCandidatesInternalMutation` via `ctx.scheduler.runAfter` |
| Multilingual Keyword Classification (Task 15.9D) | ⏳ IN_PROGRESS | Keyword-based classification implemented, but ⚠️ BLOCKED for supervised ML: No labeled Telugu/Kannada data; models_loaded: False |

### Previously Reported Test Results

#### Convex Tests (TypeScript)

| Test File | Test Count | Status |
|-----------|------------|--------|
| `convex/risk.test.ts` | 367 tests | ✅ Verified |
| `convex/graph.test.ts` | 75 tests | Verified |
| `convex/documents.test.ts` | 102 tests | Verified |
| `convex/citizen_feedback.test.ts` | 100 tests | ✅ Verified |
| `convex/historicalEvidence.test.ts` | 32 tests | Verified |
| `convex/ml_service.test.ts` | 35 tests | Verified |
| `convex/citizen_qa.test.ts` | 33 tests | ✅ Verified |
| `convex/prioritization.test.ts` | 47 tests | ✅ Verified (new for Task 4A & 4B) |
| `convex/document_kb_integration.test.ts` | 29 tests | ✅ Verified (new for Task 5B) |
| **Total** | **820 tests** | All pass, 0 fail |

**Note:** Test counts verified via `bun test --run`. Execution Task 4 added 47 total tests (24 core + 15 verification + 8 review persistence tests). Task 5B added 29 new tests for document-to-Knowledge Graph integration. Task 6B added 12 new tests for trigger chain integration. Task 7 added 23 new tests for historical evidence and mitigation integration.

#### Python Tests (ML Service)

| Test File | Test Count | Status |
|-----------|------------|--------|
| `tests/test_model_service.py` | 93 tests | ✅ Verified |
| `tests/test_endpoints.py` | 22 tests | ✅ Verified |
| `tests/test_schemas.py` | 22 tests | ✅ Verified |
| `tests/test_convex_client.py` | 9 tests | ✅ Verified |
| `tests/test_classification_integration.py` | 28 tests | ✅ Fixed & Verified |
| `tests/test_extract_poc.py` | 43 tests | ✅ Verified |
| `tests/test_paimana_extraction.py` | 30 tests | ✅ Verified |
| **Total** | **163 tests** | All pass, 0 fail |

**Note:** All tests are helper-level unit tests validating logic and expected behaviors, not Convex production-function integration tests.

### In Progress

| Component | Status | Gaps |
|-----------|--------|------|
| ML Service Integration | ⏳ IN_PROGRESS | `/health` reports `models_loaded: False` (no trained models) - keyword-based classification implemented |
| Backend-to-ML Integration | ✅ Done | Convex-to-ML integration complete (INT-01, INT-01A complete, INT-01B blocked) |
| Frontend Foundation | ⏳ IN_PROGRESS | Login/signup pages implemented, homepage/auth flow complete, protected routes configured |
| Auth Manual Verification | ⏳ IN_PROGRESS | Logout flow needs verification, account deletion pending, role protection pending |
| Better Auth HTTP Routes | ⏳ IN_PROGRESS | Signup flow not tested, verification flow incomplete |
| Setup Reproduction | ⏳ IN_PROGRESS | Second team member must independently verify SETUP_GUIDE.md |
| INT-01B Live Verification | ⛔ BLOCKED | FastAPI not deployed, ML_SERVICE_URL not configured in Convex deployment |
| Citizen Q&A Intelligence | ✅ COMPLETED | `convex/citizen_qa.ts` with multilingual support, source attribution, historical safeguards, RBAC |
| Risk Analysis and Mitigation Intelligence (Execution Task 2) | ✅ COMPLETED | `convex/risk.ts`, `convex/riskInternal.ts` with document-derived risk generation, citizen feedback to risk, historical evidence integration, unified risk intelligence API |
| Multilingual Feedback Intelligence (Execution Task 3) | ✅ COMPLETED | 5-language keyword classification verified; extract-response parsing defect fixed; `retryClassification` added; LLM provider integration confirmed absent (not required); supervised ML remains BLOCKED |
| Cross-Project Infrastructure Prioritization (Execution Task 4) | ✅ COMPLETED | `convex/prioritization.ts` + `prioritization_helpers.ts` with 5-component scoring, transparent methodology, official review workflow, admin cross-project view, draft isolation; 47 unit tests (inc. 8 review persistence tests) |
| Official Priority Review Persistence (Execution Task 4B) | ✅ COMPLETED | `priority_reviews` table schema; `getProjectPriorityReviews`, `getAllPriorityReviews` queries; override validation; 8 new tests |
| Document-to-Knowledge Graph Integration (Task 5B) | ✅ COMPLETED | `convex/document_kb_integration.ts` with entity extraction, source passage preservation, validation, HTTP endpoint auth, idempotency; 29 unit tests; evidence type fixed to `inferred_relationship` |

### Multilingual Feedback Intelligence (Execution Task 3)

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| FI-01 | Language/script detection for 5 variants (en, te, te-Latn, kn, kn-Latn) | Phase 3 | Devendra | ✅ COMPLETED (unit-tested) | `model_service.py` detect_language | Unicode ranges for te/kn; keyword heuristics for te-Latn/kn-Latn; 33 detection tests |
| FI-02 | Five-category keyword classification (environmental, social, technical, financial, legal) | Phase 3 | Devendra | ✅ COMPLETED (unit-tested) | `model_service.py` classify | Keyword sets for all 5 languages; not a trained ML model |
| FI-03 | UNCLASSIFIED handling for ambiguous text | Phase 3 | Devendra | ✅ COMPLETED (unit-tested) | MIN_CLASSIFICATION_THRESHOLD | Returns category=unclassified, confidence 0.3, flagged for human review |
| FI-04 | Entity extraction (locations, stakeholders, infrastructureTypes, dates) | Phase 3 | Devendra | ✅ COMPLETED (unit-tested) | Pattern-based regex | Pattern-based, not model-based NER |
| FI-05 | Original feedback preservation | Phase 6 | Devendra | ✅ COMPLETED | `citizen_feedback.ts` submitFeedback | Content stored unchanged; language/script metadata preserved |
| FI-06 | Confidence and transparent classification method | Phase 6 | Devendra | ✅ COMPLETED | `method` field (keyword/ml_model), `isModelReady` | Stored in ml_classification_results; isModelReady: false while models untrained |
| FI-07 | Human review workflow and audit history | Phase 6 | Devendra | ✅ COMPLETED | `updateReviewStatus`, reviewHistory | Reviewer, timestamp, status, notes appended per review |
| FI-08 | Convex-to-FastAPI classification trigger and write-back | Phase 6 | Devendra | ✅ COMPLETED (unit-tested) | `classifyFeedback` internalAction, `ml_service.ts` HTTP endpoint | Authenticated write-back with idempotency; **live verification BLOCKED** (INT-01B) |
| FI-09 | Extract-response parsing defect (entities always empty) | Phase 6 | Devendra | ✅ FIXED (this task) | `citizen_feedback.ts:494` | `/extract` returns `results: [EntityExtraction]`; code previously read `.locations` off the wrapper array — now reads `results[0]`; regression test added |
| FI-10 | Retry path for failed classification | Phase 6 | Devendra | ✅ COMPLETED (this task) | New `retryClassification` mutation | Owner-only; failed → pending; cron picks up on next 5-min run; 3 tests added |
| FI-11 | Processing status transitions (pending/processing/completed/failed) | Phase 6 | Devendra | ✅ COMPLETED (unit-tested) | `classifyPendingFeedback` batch of 10 | Status set to processing before classification; failed items marked failed |
| FI-12 | Grouping, prioritization, citizen concern integration | Phase 5+ | Devendra | ✅ COMPLETED | `getGroupedConcerns`, `createRiskCandidateFromFeedback` | Frequency × confidence × category weight; CITIZEN_VOICE provenance |
| FI-13 | LLM provider integration (FreeLLMAPI: Google AI Studio, OpenRouter, Z.ai, NVIDIA NIM, Groq) | — | Devendra | ✅ VERIFIED ABSENT — NOT REQUIRED | Repo-wide search | No provider referenced in application code; classification is deterministic keyword fallback; no LLM dependency exists in current architecture; adding one is out of scope |
| FI-14 | Supervised ML training (mBERT/XLM-R) | Phase 3 | Devendra | ⛔ BLOCKED | Labeled Telugu/Kannada infrastructure feedback data | No suitable dataset available (see ML-03..ML-08); do not fabricate data or metrics |

### Cross-Project Infrastructure Prioritization (Execution Task 4)

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|-------|--------|--------------|---------------------|
| PR-01 | 5-component scoring methodology (citizen demand, urgency, risk, feasibility, evidence) | Phase 5+ | Devendra | ✅ COMPLETED (unit-tested) | `prioritization_helpers.ts` | Weights configurable; provisional defaults documented; all 5 components tested |
| PR-02 | Citizen demand scoring from feedback | Phase 5+ | Devendra | ✅ COMPLETED (unit-tested) | `citizen_feedback.ts`, `prioritization_helpers.ts` | Category-weighted, logarithmic normalization; missing data flagged |
| PR-03 | Urgency & public need scoring | Phase 5+ | Devendra | ✅ COMPLETED (unit-tested) | `projects.ts`, `prioritization_helpers.ts` | Status baseline + timeline + keyword heuristics; missing end date flagged |
| PR-04 | Risk intelligence scoring (no auto-deprioritization) | Phase 5+ | Devendra | ✅ COMPLETED (unit-tested) | `risk.ts`, `prioritization_helpers.ts` | Only ACCEPTED risks counted; higher awareness = higher score; INSUFFICIENT_DATA neutral |
| PR-05 | Feasibility scoring from documents | Phase 5+ | Devendra | ✅ COMPLETED (unit-tested) | `documents.ts`, `prioritization_helpers.ts` | DPR/EIA/feasibility docs; verified > completed > missing; timeline check |
| PR-06 | Evidence completeness & confidence scoring | Phase 5+ | Devendra | ✅ COMPLETED (unit-tested) | `evidence_items`, `citizen_feedback`, `prioritization_helpers.ts` | Verified (1.0) vs unverified (0.4) weighting; diversity bonus; missing flagged |
| PR-07 | Cross-project ranking with transparent explanation | Phase 5+ | Devendra | ✅ COMPLETED (unit-tested) | `prioritization.ts` | `getPrioritizedProjects` + `getAllProjectsPrioritization` (admin); rank by overall score |
| PR-08 | Draft project isolation (citizens see only published) | Phase 5+ | Devendra | ✅ COMPLETED (unit-tested) | `projects.ts` status field | `includeDrafts` flag; public statuses: active, completed |
| PR-09 | Official review workflow with override | Phase 5+ | Devendra | ✅ COMPLETED (unit-tested) | `prioritization.ts`, `schema.ts` | `reviewProjectPriority` mutation; editor/owner can review; admin finalizes; overrideScore supported; review persisted to `priority_reviews` table |
| PR-10 | Authorization & project access enforcement | Phase 5+ | Devendra | ✅ COMPLETED (unit-tested) | Reuses `checkUserAuthorized`, `checkProjectAccess` | Owner/editor/viewer/none roles; admin for cross-project view |
| PR-11 | Unit tests for all components & edge cases | Phase 5+ | Devendra | ✅ COMPLETED | 24 tests in `prioritization.test.ts` | Ranking, ties, missing data, auth, drafts, review, high-need-with-risks |

### Not Started

| Component | Phase | Status |
|-----------|-------|--------|
| MVP Frontend Dashboard | Phase 7 | ❌ NOT_STARTED |
| E2E Tests & Hardening | Phase 8 | ⏳ IN_PROGRESS |
| Documentation & Handoff | Phase 9 | ❌ NOT_STARTED |

---

## C. Not Started Tasks

### Phase 3 — ML Service Core

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| ML-01 | Dataset source verification and recovery | Phase 3 | Devendra | ✅ Done | Sources verified: Public_Grievance (12.5K US civic complaints), Naamapadam (non-commercial license), PAIMANA (inaccessible) | US civic complaints ≠ Indian infrastructure feedback; license blocked for Naamapadam |
| ML-02 | Verify dataset licences and contents | Phase 3 | Devendra | ✅ Done | ML-01 | Naamapadam: CC-BY-NC-4.0 (non-commercial); Public_Grievance: CC0 (verified); PAIMANA: unavailable | Naamapadam blocked; Public_Grievance not domain-appropriate |
| ML-03 | Dataset preparation for mBERT | Phase 3 | Devendra | ❌ BLOCKED | ML-01, ML-02 | No infrastructure-specific labeled data in target languages | No Telugu/Kannada labels available |
| ML-04 | Dataset preparation for XLM-R | Phase 3 | Devendra | ❌ BLOCKED | ML-01, ML-02 | No infrastructure-specific labeled data in target languages | No Telugu/Kannada labels available |
| ML-05 | Load mBERT model (`google-bert/bert-base-multilingual-cased`) | Phase 3 | Devendra | ❌ BLOCKED | ML-03 | Model requires labeled data to train | No training data available |
| ML-06 | Load XLM-R model (`FacebookAI/xlm-roberta-base`) | Phase 3 | Devendra | ❌ BLOCKED | ML-04 | Model requires labeled data to train | No training data available |
| ML-07 | Model training and validation | Phase 3 | Devendra | ❌ BLOCKED | ML-05, ML-06 | No labeled infrastructure data | Blocked: no Telugu/Kannada classification labels |
| ML-08 | Update `/health` endpoint: `models_loaded: true` | Phase 3 | Devendra | ❌ BLOCKED | ML-05, ML-06 | Models not loaded (weights not present) | Keyword classifier ≠ trained model |
| ML-09 | Implement `/classify` endpoint | Phase 3 | Devendra | INCOMPLETE | ML-07, ML-08 | Keyword-based `/classify` implemented; `/health` returns `models_loaded: False` | Keyword classifier ≠ trained ML model; supervised classification not trained |
| ML-10 | Implement `/extract` endpoint | Phase 3 | Devendra | INCOMPLETE | ML-07, ML-08 | Pattern-based `/extract` implemented; not model-based NER | Regex patterns implemented, no trained NER model |
| ML-11 | Implement `/analyze` endpoint | Phase 3 | Devendra | INCOMPLETE | ML-09, ML-10 | Classification implemented via keyword | Combined analyze with keyword classification works |
| ML-12 | Generate experiment reports | Phase 3 | Devendra | INCOMPLETE | ML-07, ML-09-11 | No supervised training performed | Keyword baseline operational but no metrics to report |

### Convex-to-ML Integration

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| INT-01 | Convex-to-ML integration | Phase 6 | Devendra | ✅ Done | ML service endpoints operational (keyword fallback) | `classifyFeedback` internalAction calls ML service |
| INT-01A | Automatic classification trigger (cron) | Phase 6 | Devendra | ✅ Done | INT-01 complete | Cron scans for pending feedback every 5 minutes |
| INT-01B | Verify deployed automatic feedback classification | Phase 6 | Devendra | ⚠️ BLOCKED | FastAPI deployed to public endpoint, ML_SERVICE_URL configured | Submit test feedback, wait for cron, verify results in DB |

### Phase 7 — MVP Frontend

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| FE-01 | Dashboard page | Phase 7 | Lucky | NOT_STARTED | None (can use mock data) | Dashboard renders with project summary |
| FE-02 | Project views (documents, feedback, concerns tabs) | Phase 7 | Lucky | NOT_STARTED | None (can use Convex API) | All tabs functional with data |
| FE-03 | Knowledge graph UI | Phase 7 | Lucky | NOT_STARTED | `graph.ts` functions available | Entity/relationship visualization |
| FE-04 | Document upload interface | Phase 7 | Lucky | NOT_STARTED | `documents.ts` API available | Upload and preview documents |
| FE-05 | Feedback submission form | Phase 7 | Lucky | NOT_STARTED | `citizen_feedback.ts` API available | Submit feedback in supported languages |
| FE-06 | Risk list/table view | Phase 7 | Lucky | NOT_STARTED | `risk.ts` API available | Risk display with filtering |
| FE-07 | Risk visualization | Phase 7 | Lucky | NOT_STARTED | Risk engine functions available | Risk chart with score indicators |
| FE-08 | Concern classification display | Phase 7 | Lucky | BLOCKED | `/classify` endpoint | Classification shown in UI |
| FE-09 | Entity extraction interface | Phase 7 | Lucky | BLOCKED | `/extract` endpoint | Extracted entities displayed |
| FE-10 | Auto-mitigation features | Phase 7 | Lucky | BLOCKED | `/analyze` endpoint | Mitigation suggestions displayed |

### Task 6 — Citizen Feedback to Risk Intelligence Integration (Execution Task 6B)

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|-------|--------|--------------|---------------------|
| FB-01 | Automatic risk candidate generation from grouped concerns | Phase 5+ | Devendra | ✅ COMPLETED | `citizen_feedback.ts` generateRiskCandidatesFromFeedback | Trigger via scheduler after classification completes |
| FB-02 | CITIZEN_VOICE provenance preservation | Phase 5+ | Devendra | ✅ COMPLETED | `evidence_items` schema | evidenceType=CITIZEN_VOICE, sourceEvidenceType=reported_concern, verificationStatus=unverified |
| FB-03 | INSUFFICIENT_DATA risk level for citizen-derived risks | Phase 5+ | Devendra | ✅ COMPLETED | `risks` schema | riskLevel=INSUFFICIENT_DATA, status=PENDING_REVIEW when factors missing |
| FB-04 | Deduplication via audit trail | Phase 5+ | Devendra | ✅ COMPLETED | `risks` auditTrail | Checks existing risks for `citizen_feedback:{concernId}` in notes |
| FB-05 | Project isolation enforcement | Phase 5+ | Devendra | ✅ COMPLETED | `checkProjectAccess` | Feedback and risk must share projectId |
| FB-06 | Retry path for failed classification | Phase 6 | Devendra | ✅ COMPLETED | `retryClassification` mutation | Owner-only; resets failed → pending |
| FB-07 | Scheduler trigger from writeClassificationResults | Phase 6 | Devendra | ✅ COMPLETED (this task) | `ml_service.ts` writeClassificationResults | ctx.scheduler.runAfter(0, generateRiskCandidatesFromFeedback, { projectId }) |
| FB-08 | Integration tests for trigger chain | Phase 6 | Devendra | ✅ COMPLETED (this task) | `citizen_feedback.test.ts` | 12 new tests covering scheduling, dedup, provenance, isolation, retry |

### Historical Evidence and Risk Mitigation Integration (Execution Task 7)

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| HE-01 | Historical evidence ingestion with PAIMANA provenance + dedup | Phase 5+ | Devendra | ✅ VERIFIED (pre-existing) | `historicalEvidence.ts` | Bearer-auth HTTP + owner mutation; checkDuplicate by month+serial+name; never invents missing values |
| HE-02 | Historical evidence retrieval by category/infrastructure type | Phase 5+ | Devendra | ✅ VERIFIED (pre-existing) | `getHistoricalEvidence` | Filters on relatedCategories/infrastructureTypes; global (not project-scoped) |
| HE-03 | Analogue matching with weighted attributes and thresholds | Phase 5+ | Devendra | ✅ VERIFIED (pre-existing) | `findHistoricalAnalogues` | 6 attributes (state/infra/categories/date/cost/duration); strong ≥0.7, moderate ≥0.4, weak ≥0.2 |
| HE-04 | Explicit reporting of missing historical evidence | Phase 5+ | Devendra | ✅ COMPLETED (this task) | `findHistoricalAnalogues` | Returns `missingHistoricalEvidence` + `totalAvailableHistoricalRecords` + `alreadyLinkedHistoricalRecords`; distinguishes not-ingested vs no-match vs all-linked |
| HE-05 | Historical analogies never become verified current facts | Phase 5+ | Devendra | ✅ VERIFIED (pre-existing) | `identifyRisk`, `addEvidence` | Historical source rejects verified_fact/reported_concern; always unverified; blocked from implementation/effectiveness evidence |
| HE-06 | Duplicate historical evidence and relationships handled safely | Phase 5+ | Devendra | ✅ VERIFIED (pre-existing) | `checkDuplicate`, `createHistoricalRelationship` | Ingestion dedup + duplicate relationship rejection |
| RM-01 | Mitigation lifecycle (proposed→approved→implemented; rejected) | Phase 5+ | Devendra | ✅ VERIFIED + 1 FIX | `risk.ts` mitigations | **Fixed**: `rejectMitigation` now guards status — implemented/rejected are terminal; prevents silent residual-risk eligibility removal |
| RM-02 | Audit history preservation with officials + timestamps | Phase 5+ | Devendra | ✅ VERIFIED (pre-existing) | `reviewHistory`, `auditTrail`, `residual_risk_assessments` | Append-only entries on every transition |
| RM-03 | Residual risk not assumed zero; ASSESSED unreachable | Phase 5+ | Devendra | ✅ VERIFIED (pre-existing) | `assessResidualRisk` | NOT_ASSESSED without eligible mitigations; single ASSESSED mitigation formula; multiple → PROVISIONAL |
| RS-01 | Risk scoring evidence sufficiency (INSUFFICIENT_DATA, no frequency-derived severity) | Phase 5+ | Devendra | ✅ VERIFIED (pre-existing) | `riskInternal.ts`, `citizen_feedback.ts` | Missing factors → null score + INSUFFICIENT_DATA; frequency never feeds factors; officials retain authority |
| RS-02 | Tests for historical/mitigation integration gaps | Phase 5+ | Devendra | ✅ COMPLETED (this task) | `risk.test.ts` | 23 new tests: reject guard (5), missing-evidence reporting (5), provenance (3), audit history (4), provenance distinguishability (2), scoring sufficiency (4) |

### Citizen Q&A Intelligence (Execution Task 1)

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| QA-01 | Multilingual Citizen Q&A query function (`askCitizenQuestion`) | Phase 7+ | Devendra | ✅ COMPLETED | `documents.ts`, `citizen_feedback.ts`, `graph.ts`, `historicalEvidence.ts` | Query returns structured answer with source attribution |
| QA-02 | Language detection for 5 languages (en, te, te-Latn, kn, kn-Latn) | Phase 7+ | Devendra | ✅ COMPLETED | Reuses ML service detection logic | All 5 languages detected correctly in tests |
| QA-03 | Source classification (documented_fact, citizen_concern, historical_analogy, unsupported) | Phase 7+ | Devendra | ✅ COMPLETED | Evidence provenance from existing tables | Sources correctly classified in answer segments |
| QA-04 | Historical evidence safeguard (never presented as current fact) | Phase 7+ | Devendra | ✅ COMPLETED | `historical_evidence` is global, always unverified | Historical sources marked `isHistorical=true`, classification=`historical_analogy` |
| QA-05 | Insufficient evidence explicit response | Phase 7+ | Devendra | ✅ COMPLETED | No matching sources across all evidence types | Returns `insufficientEvidence: true` with reason |
| QA-06 | Project isolation and RBAC enforcement | Phase 7+ | Devendra | ✅ COMPLETED | Reuses `checkUserAuthorized`, `checkProjectAccess` | Unauthorized users rejected; cross-project access blocked |
| QA-07 | Unit tests for language detection, classification, answer building, safeguards | Phase 7+ | Devendra | ✅ COMPLETED | 33 new tests in `citizen_qa.test.ts` | All 684 Convex tests pass |

### Risk Analysis and Mitigation Intelligence (Execution Task 2)

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| RI-01 | Document-derived risk intelligence (auto-generation after processing) | Phase 5+ | Devendra | ✅ COMPLETED | `documents.ts` scheduling, `riskInternal.ts` PILOT_FACTORS | `generateRiskCandidatesInternalMutation` triggered on document completion; preserves doc IDs, chunks, passages, provenance |
| RI-02 | Knowledge Graph connections for risk candidates | Phase 5+ | Devendra | ✅ COMPLETED | `graph.ts` entities/relationships | Entity/relationship validation in `identifyRisk`, `createRiskCandidateFromFeedback` |
| RI-03 | Duplicate prevention and retry-safe processing | Phase 5+ | Devendra | ✅ COMPLETED | `riskInternal.ts` dedupMap, processingAttempt | Dedup keys from factorId/entityId; stale worker protection via processingAttempt |
| RI-04 | Failure recording and recovery for risk generation | Phase 5+ | Devendra | ✅ COMPLETED | `documents.ts` retry logic, `riskInternal.ts` error array | `retryDocumentProcessing` increments attempt; errors returned in result |
| RI-05 | Citizen feedback to risk intelligence (grouped concerns, prioritization) | Phase 5+ | Devendra | ✅ COMPLETED | `citizen_feedback.ts` getGroupedConcerns, `risk.ts` createRiskCandidateFromFeedback | Recurring concern grouping by entity; CITIZEN_VOICE provenance preserved; frequency-based priority scoring |
| RI-06 | Historical evidence integration (PAIMANA records, analogue matching) | Phase 5+ | Devendra | ✅ COMPLETED | `historicalEvidence.ts`, `risk.ts` findHistoricalAnalogues, getHistoricalAnalogues | Global historical evidence; match scoring with rationale; HISTORICAL_ANALOG provenance, always unverified |
| RI-07 | Risk assessment and mitigation (5 categories, likelihood/impact/exposure, INSUFFICIENT_DATA) | Phase 5+ | Devendra | ✅ COMPLETED | `risk.ts` 15 exports, `riskInternal.ts` helpers | Five categories; optional risk factors → INSUFFICIENT_DATA; inherentRiskScore = likelihood × impact × exposure |
| RI-08 | Mitigation workflow (recommendations, review, approval, implementation, effectiveness) | Phase 5+ | Devendra | ✅ COMPLETED | `risk.ts` suggestMitigations → createMitigationCandidate → approve/reject → implement → verifyEffectiveness | Proposed/approved/rejected/implemented states; effectiveness always PROVISIONAL without quantitative method |
| RI-09 | Residual risk calculation and audit history | Phase 5+ | Devendra | ✅ COMPLETED | `risk.ts` assessResidualRisk, `residual_risk_assessments` table | Single assessed mitigation → ASSESSED; multiple → PROVISIONAL; INSUFFICIENT_DATA handled |
| RI-10 | Unified risk intelligence API (getProjectRiskIntelligence) | Phase 5+ | Devendra | ✅ COMPLETED | `risk.ts` getProjectRiskIntelligence query | Aggregates risks, concerns, evidence, historical analogs, mitigations with verification status |
| RI-11 | RBAC enforcement and cross-project isolation | Phase 5+ | Devendra | ✅ COMPLETED | `riskInternal.ts` checkUserProjectRole | Owner/editor/viewer/none roles; viewer cannot mutate; project-scoped evidence enforced |
| RI-12 | Unit tests for all risk intelligence components | Phase 5+ | Devendra | ✅ COMPLETED | 344 tests in `risk.test.ts` | All 684 Convex tests pass |

### Phase 8 — Testing & Hardening

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| TEST-01 | End-to-end tests | Phase 8 | Shared | NOT_STARTED | All features implemented | E2E tests passing |
| TEST-02 | Load testing | Phase 8 | Shared | NOT_STARTED | All features implemented | Load tests documented |
| TEST-03 | Auth manual verification | Phase 8 | Devendra | NEEDS_VERIFICATION | Better Auth routes | Manual browser testing complete |
| TEST-04 | Multi-project isolation testing | Phase 8 | Devendra | NOT_STARTED | Multiple test projects | Isolation verified |
| TEST-05 | Residual risk calculation verification | Phase 8 | Devendra | NOT_STARTED | Risk engine completion | Residual risk tests pass |
| TEST-06 | Historical evidence safeguards verification | Phase 8 | Devendra | NOT_STARTED | Historical evidence table | Safeguards verified |

### Phase 9 — Documentation & Handoff

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| DOC-01 | Deployment guide | Phase 9 | Devendra | NOT_STARTED | All features working | Guide complete |
| DOC-02 | Handoff checklist | Phase 9 | Devendra | NOT_STARTED | All phases complete | Checklist complete |
| DOC-03 | Final documentation review | Phase 9 | Devendra | NOT_STARTED | All documentation updated | Review complete |

---

## D. Partially Completed Tasks

### Risk Engine Verification

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| VER-01 | Risk identification tests | Phase 5 | Devendra | ✅ Done | None | 309 tests in `risk.test.ts` verify logic. Note: helper-level tests, not Convex integration tests |
| VER-02 | Risk level classification tests | Phase 5 | Devendra | ✅ Done | VER-01 | Tests verify classification from scores including INSUFFICIENT_DATA handling |
| VER-03 | Mitigation effectiveness tests | Phase 5 | Devendra | ✅ Done | VER-01, VER-02 | Fixed: always returns PROVISIONAL. Tests added to verify percentage + evidence ref does NOT produce ASSESSED. Schema updated to make risk factors optional. |
| VER-04 | Residual risk calculation tests | Phase 5 | Devendra | ✅ Done | VER-03 | Tests verify NOT_ASSESSED states, null inherentRiskScore handling, and mitigation snapshots |
| VER-05 | Historical evidence safeguards tests | Phase 5 | Devendra | ✅ Done | None | Tests verify multi-project access prevention and historical evidence cannot establish verified current facts |
| VER-06 | Evidence-items auto-creation tests | Phase 5 | Devendra | ✅ Done | Prompt 7 requirement clarification | Tests verify existing logic in identifyRisk and addEvidence |
| VER-07 | Cross-project access tests | Phase 5 | Devendra | ✅ Done | VER-05 | Tests verify multi-project scenario rejection |

### Authentication Manual Verification

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| AUTH-01 | Signup flow | Phase 2 | Devendra | NEEDS_VERIFICATION | None | Browser testing complete, success confirmed |
| AUTH-02 | Login flow | Phase 2 | Devendra | NEEDS_VERIFICATION | None | Browser testing complete, redirects verified |
| AUTH-03 | Session persistence | Phase 2 | Devendra | NEEDS_VERIFICATION | AUTH-02 | Session maintained across pages |
| AUTH-04 | Logout flow | Phase 2 | Devendra | NEEDS_VERIFICATION | AUTH-03 | Session cleared from browser |
| AUTH-05 | Account deletion | Phase 2 | Devendra | NEEDS_VERIFICATION | AUTH-04 | Account removed from database |
| AUTH-06 | Role protection | Phase 2 | Devendra | NEEDS_VERIFICATION | None | Protected routes enforce RBAC |

### Better Auth HTTP Route Verification

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| BA-01 | HTTP routes functional | Phase 2 | Devendra | NEEDS_VERIFICATION | None | Routes tested in browser, responses verified |
| BA-02 | Route configuration | Phase 2 | Devendra | NEEDS_VERIFICATION | None | Endpoint testing confirms HTTP 200 responses |
| BA-03 | Session table sync | Phase 2 | Devendra | NEEDS_VERIFICATION | BA-01 | Database verified with `bunx convex db` |

### Independent Setup Reproduction

| Task ID | Description | Phase | Owner | Status | Dependencies | Completion Criteria |
|---------|-------------|-------|-------|--------|--------------|---------------------|
| SETUP-01 | SETUP_GUIDE.md completion | Phase 0 | Second team member | IN_PROGRESS | None | Second member completes all SETUP_GUIDE steps successfully |

---

## E. Outstanding Risk Engine Requirements

**Status:** ✅ COMPLETED - All Prompt 7 defects have been corrected

The following requirements from Prompt 7 have been fully implemented and verified:

### 1. Residual Risk Calculation ✅ Done

**Implementation:**
- `assessResidualRisk` now calculates residual risk when eligible mitigations exist
- `eligibleMitigationIds` and `mitigationEffectivenessSnapshots` are populated in history
- INSUFFICIENT_DATA risks are handled (cannot calculate residual risk)
- Formula: `inherentRiskScore × (1 - effectiveness/100)` for single assessed mitigation
- Multiple mitigations remain PROVISIONAL (no defensible combination formula)

### 2. Mitigation Effectiveness Verification ✅ Done (Fixed)

**Implementation:**
- Always returns PROVISIONAL - there is no defensible quantitative validation method
- Evidence references are validated (existence, same-project) but do not constitute quantitative effectiveness
- **Schema Fix**: Risk factors (`likelihood`, `impact`, `exposure`) in `risks` table are now optional to support INSUFFICIENT_DATA
- **Schema Fix**: `risk_scales` table factors are now optional with `inherentRiskScore` nullable
- **Schema Fix**: `residual_risk_assessments.inherentRiskScore` is now nullable to preserve null for INSUFFICIENT_DATA cases
- **Mutation Fix**: `assessResidualRisk` now preserves `null` inherentRiskScore instead of converting to 0
- **Test Added**: Verifies percentage + evidence ref must NOT produce ASSESSED
- ASSESSED is not currently achievable; will be when a quantitative methodology is implemented
- Invalid percentages (outside 0-100) and evidence references are rejected

### 3. Evidence Items Creation ✅ Done (Existing)

**Implementation:**
- `identifyRisk` already creates `evidence_items` records
- Verification status is derived consistently from evidence records or `evidence_verifications` table

### 4. Historical Evidence Safeguards ✅ Verified

**Implementation:**
- Historical evidence is global (not project-scoped) per schema
- Cannot independently establish verified current risk, implementation, or effectiveness
- Safeguards enforced at both schema and mutation levels

### 5. Cross-Project Isolation ✅ Verified

**Implementation:**
- Document evidence must belong to same project
- Citizen feedback evidence must belong to same project
- Tests verify project isolation

### 6. Historical Evidence Cannot Verify Current Risk ✅ Verified

**Implementation:**
- Historical evidence (HISTORICAL_ANALOG) is always marked `verificationStatus: "unverified"`
- Schema and mutations reject attempts to mark historical evidence as `verified`
- Tests verify historical evidence alone cannot establish:
  - Verified current risk (`riskLevel != INSUFFICIENT_DATA` via historical only)
  - Verified implementation (historical_evidence blocked for implementationEvidenceRef)
  - Verified effectiveness (historical_evidence blocked for effectivenessEvidenceRef)

### 7. Evidence-Item Creation on Risk Creation ✅ Verified

**Implementation:**
- `identifyRisk` mutation automatically inserts `evidence_items` record during risk creation (lines 363-379 in risk.ts)
- Evidence provenance (DOCUMENTED, CITIZEN_VOICE, HISTORICAL_ANALOG) is derived automatically from evidenceRef source
- Verification status is derived from `evidence_verifications` table for documents/feedback
- Historical evidence always derives `proofStatus: "unverified"` per safeguard

### 8. Missing Evidence / INSUFFICIENT_DATA Handling ✅ Verified

**Implementation:**
- When likelihood, impact, or exposure is missing, `inherentRiskScore` is `null`
- `riskLevel` is set to `INSUFFICIENT_DATA` (separate from low/medium/high/critical)
- `getPrioritizedRisks` sorts INSUFFICIENT_DATA risks last
- Tests verify null inherentRiskScore preservation and handling

### 9. Mitigation Recommendations ✅ Verified

**Implementation:**
- `suggestMitigations` query filters templates by category match with risk
- Cross-project template leakage prevented (projectId must match or be null/global)
- `createMitigationCandidate` validates template belongs to same project
- `missingCoverage` correctly computed from existing project mitigations
- Tests verify template filtering and cross-project isolation

### 10. RBAC and Authorized Risk Updates ✅ Verified

**Implementation:**
- `checkUserProjectRole` returns owner/editor/viewer/none based on project_members table
- Viewer role cannot perform mutations (identifyRisk, addEvidence, etc.)
- Owner role has full access
- Editor role can mutate risks and mitigations
- Tests verify role matrices for all 15 exported functions

---

## F. Scope Decisions and Open Questions

### vectorEmbedding Field

**Status:** DECISION_NEEDED

**Query:** Is `vectorEmbedding?: number[]` (specified in SHARED_CONTRACTS.md line 140) required for current scope or deferred to future embedding-based evidence search?

**Current State:**
- `SHARED_CONTRACTS.md` specifies the field should exist
- `convex/schema.ts` does NOT include this field in `evidence_items` table
- Implementation timing to be decided based on scope confirmation

### Residual Risk Calculation Timing

**Status:** ✅ IMPLEMENTED

**Implementation:**
- `assessResidualRisk` mutation auto-calculates residual risk when:
  - Only ONE eligible mitigation exists (status=implemented, effectivenessLevel=ASSESSED)
  - Formula: `inherentRiskScore × (1 - effectiveness/100)`
- Multiple eligible mitigations remain PROVISIONAL (no defensible combination formula)
- INSUFFICIENT_DATA risks cannot calculate residual risk (inherentRiskScore=null)
- Result is stored in `residual_risk_assessments` audit table

### Evidence-Item Creation on Risk Creation

**Status:** ✅ IMPLEMENTED

**Implementation:**
- `identifyRisk` mutation automatically creates `evidence_items` record on risk creation (lines 363-379 in risk.ts)
- Evidence provenance (DOCUMENTED, CITIZEN_VOICE, HISTORICAL_ANALOG) is derived automatically
- Verification status is derived from `evidence_verifications` table for documents/feedback
- Historical evidence is always unverified (cannot establish verified current facts)

---

## G. Ownership Matrix

### Devendra (Coordinator)

| Responsibility | Status |
|----------------|--------|
| Backend (Convex, auth, APIs) | IMPLEMENTED |
| Knowledge graph | IMPLEMENTED |
| Risk engine | IMPLEMENTED |
| ML models and FastAPI service | BLOCKED | No labeled infrastructure data available (Public_Grievance = US civic complaints); models untrainable
| Dataset research and preparation | BLOCKED | Naamapadam license: CC-BY-NC-4.0 (non-commercial); no Telugu/Kannada labels for classification; PAIMANA portal inaccessible
| Convex-to-ML integration | BLOCKED | Pending: actual model training requires verified labeled data
| Testing and hardening | IN_PROGRESS |
| Documentation and handoff | NOT_STARTED |

### Lucky (Dev 3)

| Responsibility | Status | Verification |
|----------------|--------|--------------|
| Frontend implementation | IN_PROGRESS | Some components implemented, verification pending |
| Login/signup pages | IMPLEMENTED | NEEDS_VERIFICATION |
| Homepage/auth flow | IMPLEMENTED | NEEDS_VERIFICATION |
| Protected routes | IMPLEMENTED | NEEDS_VERIFICATION |
| Theme/tooling setup | IMPLEMENTED | VERIFIED |
| Dashboard and project views | NOT_STARTED | Pending API contracts |
| Document/upload interfaces | NOT_STARTED | Awaiting backend |
| Knowledge graph visualization | NOT_STARTED | Awaiting backend |
| Risk visualization | NOT_STARTED | Awaiting risk engine |
| Frontend integration | BLOCKED | Awaiting ML service |

**Note:** Lucky owns frontend implementation including knowledge graph visualization and risk visualization components. Login/signup, homepage, and protected routes are implemented but await manual verification.

### Shared

| Responsibility | Status | Owner |
|----------------|--------|-------|
| E2E tests | IN_PROGRESS | All |
| Load testing | NOT_STARTED | All |
| Deployment preparation | NOT_STARTED | Devendra |
| Final documentation review | NOT_STARTED | Devendra |

---

## H. Recommended Implementation Order

Based on dependencies and risk prioritization:

**1. Critical Path (Phase 3 Prerequisites)**
- ML-01: Dataset source verification and licence check
- ML-03/04: Dataset preparation (can proceed in parallel)

**2. Risk Engine Gaps (internal Phase 5)**
- VER-04: Review existing residual-risk tests
- VER-05/06: Historical evidence and cross-project tests
- Clarify the residual-risk calculation formula
- Decide whether calculation is automatic or on-demand
- Implement only after explicit approval (safety warning applies)

**3. ML Service Core (Phase 3)**
- ML-05: Load mBERT (independent of ML-07 training)
- ML-06: Load XLM-R (independent of ML-07 training)
- ML-07: Train and validate models
- ML-08-11: Implement FastAPI endpoints

**4. Backend Integration (Phase 6)**
- INT-01: Convex-to-ML integration
- Auth manual verification (BA-01, AUTH-03, AUTH-06)

**5. Frontend (Phase 7 - Parallel Development)**
- FE-01 to FE-07: Non-ML features can proceed immediately
- FE-08-10: Blocked until Phase 3 complete

**6. Testing & Hardening (Phase 8)**
- VER-01-03: Complete risk engine tests
- TEST-04-06: Integration tests
- TEST-01: E2E tests

**7. Documentation & Handoff (Phase 9)**
- DOC-01: Deployment guide
- DOC-02: Configuration documentation
- DOC-03: Handoff checklist

---

## I. Progress Tracking Rules

Status values used in this document:
- `NOT_STARTED` - Task has not been begun
- `IN_PROGRESS` - Work is actively underway
- `BLOCKED` - Dependencies prevent progress
- `NEEDS_VERIFICATION` - Implementation complete, requires manual verification
- `COMPLETED` - Implemented and verified
- `DEFERRED` - Moved to future scope

**Task Register Format:**
Task tables in Sections C, D include:
- Task ID
- Description
- Internal phase
- Owner
- Status
- Dependencies
- Completion criteria or verification evidence

**Note:** Section B (Current Project Progress) contains summary tables of implemented/testing status. Section J (Verification Notes) contains evidence documentation, not task registers. These use different formatting conventions appropriate to their purpose.

---

## J. Verification Notes

**Audited Files:**
- `convex/schema.ts` - 14 application tables + 6 Better Auth tables = 20 total (IMPLEMENTED, NOT_TESTED)
- `convex/risk.ts` - 15 exported functions, residual risk NOT auto-calculated (IMPLEMENTED, NOT_TESTED)
- `convex/risk.test.ts` - 201 tests (helper-level unit tests verifying logic)
- `convex/graph.ts` - 18 exported functions (IMPLEMENTED, NOT_TESTED)
- `convex/graph.test.ts` - 78 tests (helper-level unit tests verifying logic)
- `convex/documents.ts` - 9 exported functions (IMPLEMENTED, NOT_TESTED)
- `convex/documents.test.ts` - 36 tests (helper-level unit tests verifying logic)
- `convex/citizen_feedback.ts` - 9 exported functions (IMPLEMENTED, NOT_TESTED)
- `convex/citizen_feedback.test.ts` - 63 tests (helper-level unit tests verifying logic, including 11 new prioritization tests)
- `ml-service/app/main.py` - Only `/health` endpoint returns `models_loaded: False` (NOT_IMPLEMENTED)
- `src/app/page.tsx` - Homepage with auth flow and dashboard placeholder (IMPLEMENTED, NOT_TESTED)
- `src/app/auth/login/page.tsx` - Login page implemented (IMPLEMENTED, NOT_TESTED)
- `src/app/auth/signup/page.tsx` - Signup page implemented (IMPLEMENTED, NOT_TESTED)
- `src/app/layout.tsx` - AuthProvider configured (IMPLEMENTED, NOT_TESTED)
- `src/hooks/use-auth-client.tsx` - Auth client with signIn/signOut/session handling (IMPLEMENTED, NOT_TESTED)

**Frontend Implementation Status:**
- Login/signup pages: IMPLEMENTED
- Homepage/auth flow: IMPLEMENTED
- Protected routes: IMPLEMENTED
- Theme/tooling setup: IMPLEMENTED
- Dashboard/project views: NOT_STARTED

**ML Service Implementation Status:**
- Models loaded: NO (only `/health` returns `models_loaded: False`)
- `/classify` endpoint: ✅ IMPLEMENTED - Keyword-based fallback for all 5 languages (en, te, kn, te-Latn, kn-Latn)
- `/extract` endpoint: ✅ PATTERN-BASED (regex, not model-based)
- `/analyze` endpoint: ✅ IMPLEMENTED - Combined analysis with keyword classification

**Task 15.9E - Feedback Intelligence (COMPLETE):**
- All 5 language/script variants supported: en, te, te-Latn, kn, kn-Latn ✅
- Language detection: Heuristic detection via Unicode patterns and Romanized keywords ✅
- 5-category classification: environmental, social, technical, financial, legal ✅ (keyword-based)
- UNCLASSIFIED handling: Returns for ambiguous text with confidence 0.3 ✅
- Confidence handling: 0-1 range, baseline floor 0.3, cap 0.95 ✅
- Entity extraction: locations, stakeholders, infrastructureTypes, dates via regex ✅
- Original feedback preservation: Stored unchanged in database ✅
- Human review workflow: `updateReviewStatus` mutation with audit trail ✅

**Task 15.9D Implementation - Multilingual Feedback Classification (IN PROGRESS):**
- Language detection: English, Telugu native, Kannada native, Romanized Telugu, Romanized Kannada ✅
- Category classification: environmental, social, technical, financial, legal ✅ (keyword-based)
- UNCLASSIFIED handling: Returns for ambiguous text with confidence 0.3 ✅
- Keyword-based fallback: Works when ML models not loaded (current state) ✅
- 605 unit tests pass ✅
- **BLOCKED**: Supervised ML training requires Telugu/Kannada labels (none available)
- **BLOCKED**: Trained models not loaded (models_loaded: False)
- **CRITICAL**: Keyword classifier is NOT a trained ML model

**ML Service Write-Back Implementation Status:**
- ML service HTTP endpoint (`convex/ml_service.ts`): IMPLEMENTED ✅
- Authentication (API key): IMPLEMENTED ✅
- Payload validation: IMPLEMENTED ✅
- Idempotency handling: IMPLEMENTED ✅
- Response mapping: IMPLEMENTED ✅
- Python client (`convex_client.py`): IMPLEMENTED with 9 tests ✅

**Convex-to-ML Integration (INT-01):** ✅ IMPLEMENTED ✅
- Write-back HTTP endpoint (`convex/ml_service.ts`): IMPLEMENTED ✅
  - Authentication via API key ✅
  - Payload validation ✅
  - Idempotency handling ✅
- `classifyFeedback` internalAction (`convex/citizen_feedback.ts`): IMPLEMENTED ✅
  - Calls ML service `/classify` endpoint ✅
  - Handles keyword fallback classification (NOT trained ML) ✅
  - Returns `isModelReady: false` to distinguish from trained model ✅
  - Calls `/extract` endpoint for entities ✅
  - Writes results via `writeClassificationResults` mutation ✅
  - Handles "unclassified" results for human review ✅
  - Prevents duplicate classification ✅
- All 605 tests pass ✅

**INT-01A: Automatic Classification Trigger:** ✅ IMPLEMENTED ✅
- `classifyPendingFeedback` internalAction (`convex/citizen_feedback.ts`): IMPLEMENTED ✅
  - Queries pending feedback by `classificationStatus = "pending"` ✅
  - Updates status to "processing" before classification ✅
  - Triggers `classifyFeedback` action for each pending item ✅
  - Handles errors gracefully, marks failed items ✅
  - Batch processes up to 10 items per run ✅
- `convex/cron.ts`: IMPLEMENTED ✅
  - Schedules every 5 minutes via `crons.interval()` ✅
  - Calls internal function (cannot be invoked externally) ✅
- `method` field added to `ml_classification_results` table to distinguish keyword vs ml_model ✅
- `isModelReady` field stored for transparency ✅

**INT-01B: Live Deployment Verification (BLOCKED):**
- FastAPI service NOT deployed to public endpoint
- `ML_SERVICE_URL` NOT configured in Convex deployment
- Cannot submit test feedback and verify cron processing
- **To verify live**: Deploy FastAPI to Render/Railway, set ML_SERVICE_URL, submit test feedback

**Test Counts (verified via `bun test --run`):**
- `convex/risk.test.ts` - 309 tests
- `convex/graph.test.ts` - 75 tests
- `convex/documents.test.ts` - 102 tests
- `convex/citizen_feedback.test.ts` - 95 tests (added 25 new tests for feedback-risk integration)
- `convex/historicalEvidence.test.ts` - 32 tests
- `convex/ml_service.test.ts` - 35 tests
- **Total: 616 tests pass, 0 fail**

**Note:** All tests are helper-level unit tests validating logic and expected behaviors. No Convex production-function integration tests exist (requires `@convex-dev/test-utils` which is not installed). All authorization and project-isolation tests validate logic patterns, not actual database operations.

**Verification Notes:**
- Risk Engine: All 7 Prompt 7 requirements (A-G) verified complete
- Schema: Risk factors now optional, supporting INSUFFICIENT_DATA handling
- Mitigation effectiveness: Always returns PROVISIONAL (verified via test at lines 1322-1342 in risk.test.ts)
- Residual risk: Handles null inherentRiskScore preservation
- Documentation: SHARED_CONTRACTS.md Section 4.4 corrected to match actual implementation

**Task 15.12 - Citizen Concern Intelligence & Unified Risk View:**
- ✅ Implemented `getGroupedConcerns` query (citizen_feedback.ts:529-876)
  - Groups feedback by category, location, stakeholder, infrastructure type
  - Calculates frequency for recurring concerns
  - Computes priority scores with transparent rules (frequency × confidence × category weight)
  - Handles UNCLASSIFIED feedback for human review
  - Preserves CITIZEN_VOICE provenance
- ✅ Implemented `createRiskCandidateFromFeedback` mutation (risk.ts:1639-1812)
  - Creates risk candidates from grouped citizen concerns
  - Links all supporting feedback records
  - Preserves CITIZEN_VOICE provenance in evidence_items
  - Deterministic deduplication via audit trail notes
  - RBAC: owner/editor can create, viewer cannot
- ✅ Implemented `getProjectRiskIntelligence` query (risk.ts:1865-2086)
  - Aggregates risks (scored and INSUFFICIENT_DATA)
  - Includes citizen concerns with frequency and categorization
  - Evidence verification status (verified/unverified counts by type)
  - Historical analogs linked via graph_relationships
  - Mitigation status summary
- ✅ Added tests: 11 new tests in citizen_feedback.test.ts (lines 574-738)
  - Category grouping logic
  - Entity grouping (location, stakeholder, infrastructure)
  - Frequency calculation
  - Priority scoring with category weights
  - UNCLASSIFIED handling
  - Provenance preservation
- ✅ TypeScript compilation passes with no errors
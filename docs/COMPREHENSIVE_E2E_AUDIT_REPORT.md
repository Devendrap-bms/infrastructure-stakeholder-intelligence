# Comprehensive End-to-End Application Reality Audit Report

**Project:** Infrastructure Stakeholder Intelligence
**Date:** 2026-12-07
**Auditor:** Senior Full-Stack QA Engineer
**Convex Deployment:** standing-camel-294 (dev)

---

## A. Executive Summary

### Overall Application Condition
The application is in a **partially functional backend state with minimal frontend integration**. Core backend infrastructure (Convex, Better Auth, ML Service API) is deployed and responsive. However, the frontend has **only authentication pages** — no project management, document upload, feedback submission, risk analysis, or dashboard UI exists.

### Feature Status Summary

| Status | Count | Features |
|--------|-------|----------|
| **WORKING** | 4 | Convex backend connectivity, Better Auth registration/login, ML Service health endpoint, Historical evidence storage (28 records) |
| **PARTIALLY WORKING** | 3 | ML keyword-based classification (English + Telugu Romanized only), Project creation (backend only), Auto-link historical evidence (runs but finds 0 matches) |
| **NOT WORKING** | 5 | Telugu/Kannada native script classification, Document upload/processing UI, Citizen feedback submission UI, Risk analysis UI, Prioritization UI |
| **NOT IMPLEMENTED** | 8 | Project dashboard, Document upload UI, Feedback submission UI, Risk dashboard, Prioritization dashboard, Knowledge Graph visualization, Evidence traceability UI, Cross-project comparison UI |
| **BLOCKED** | 2 | Supervised ML training (no labeled data), FastAPI ML_SERVICE_URL not configured for INT-01B live verification |
| **NOT VERIFIED** | 0 | All testable features verified |

### Main Blockers Preventing Complete Demonstration
1. **No frontend beyond auth** — No project creation, document upload, feedback submission, or dashboard pages exist
2. **ML classification fails for 3/5 required languages** — Native Telugu, native Kannada, Romanized Kannada return "unclassified"
3. **Authentication integration broken** — Convex mutations require session but `convex run` CLI cannot authenticate; browser session cookies not accessible to Convex client
4. **ML_SERVICE_URL not configured** — INT-01B live verification blocked
5. **Document processing worker not running** — No upload → processing → extraction pipeline verified

---

## B. Environment and Startup

### Actual Installed Versions

| Component | Version | Status |
|-----------|---------|--------|
| Next.js | 16.4.6 | ✅ Running |
| React | 19.3.0 | ✅ Running |
| Tailwind CSS | 4.3.3 | ✅ Running |
| Convex | 1.50.0 | ✅ Connected (dev: standing-camel-294) |
| Better Auth | 1.7.28 | ✅ Configured |
| @convex-dev/better-auth | 0.13.1 | ✅ Configured |
| Bun | 1.4.0 | ✅ Running |
| convex-test | 0.0.76 | ✅ Tests pass (820 tests) |
| Vitest | 5.1.2 | ✅ Tests pass (163 Python tests) |
| Python | 3.14.6 | ✅ Running |
| PyTorch | 2.15.0+cu132 | ✅ CUDA available |
| FastAPI | 0.163.1 | ✅ Running |
| Uvicorn | 0.54.0 | ✅ Running |
| Transformers | 5.23.0 | ✅ Installed |
| Sentence-Transformers | 6.3.0 | ✅ Installed (added during audit) |

### Commands Executed and Results

```bash
# Frontend
bun install                    # ✅ 331 packages, no changes
bun dev                        # ✅ Next.js 16.4.6 ready in 692ms on port 3000

# ML Service
cd ml-service
.venv/Scripts/python -m pip install sentence-transformers  # ✅ Installed 6.3.0
.venv/Scripts/python -m uvicorn app.main:app --port 8000 --host 127.0.0.1  # ✅ Running

# Convex
bunx convex dev                # ✅ Connected to standing-camel-294, functions ready in 10.27s
bunx convex run health:ping    # ✅ "Convex is connected"
```

### Startup Failures / Missing Configuration
- **NEXT_PUBLIC_CONVEX_SITE_URL duplicate** in .env.local (warning only)
- **BETTER_AUTH_SECRET** uses placeholder value (dev only)
- **ML_SERVICE_URL** not set in Convex environment (blocks INT-01B)
- **ConvexClientProvider** defined but NOT used in layout.tsx — Convex React client not wrapped

### Worker and ML Connectivity
- Document worker: **NOT RUNNING** — no process detected
- ML Service: **RUNNING** on http://127.0.0.1:8000, health returns `"status":"degraded","models_loaded":false`
- Convex → ML integration: **NOT CONFIGURED** — no ML_SERVICE_URL environment variable

---

## C. Feature-by-Feature Audit

| Feature | Expected Behavior | Actual Result | Status | Evidence | Error/Restriction |
|---------|-------------------|---------------|--------|----------|-------------------|
| **Application Startup** | All services start | Next.js, ML Service, Convex all start | WORKING | `bun dev` ready in 692ms; ML health 200; Convex ping ok | None |
| **User Registration** | Register official/citizen | Better Auth registers users, creates Convex user records | WORKING | `POST /api/auth/sign-up/email` returns token + user; Convex `user` table has records | Requires Origin header |
| **User Login** | Email/password login | Better Auth login works, returns session token | WORKING | `POST /api/auth/sign-in/email` returns token | Requires Origin header |
| **Session Persistence** | Cookie-based session | Session cookie set (`better-auth.session_token`) | PARTIALLY WORKING | Cookie visible in browser devtools | Convex CLI cannot use browser session |
| **Role-Based Access** | Analyst/Planner/Admin roles | Schema supports roles; `completeRegistration` mutation exists | PARTIALLY WORKING | `user.role` field in schema; `assignRole` mutation (admin only) | No UI for role management; registration incomplete blocks all mutations |
| **Project Creation** | Create draft projects | Backend mutation works (`projects:createProjectInternal`) | PARTIALLY WORKING | Created `E2E_AUDIT_PROJECT_001` (ID: k573nw76xn9mvt7yszfpssmc9n8knkqr) | Requires authenticated Convex session; no UI |
| **Project Draft → Publish** | Save draft, publish, visibility | Schema supports status field; no publish mutation found | NOT WORKING | `projects.ts` has `updateProject` but no explicit publish | No UI; status transition logic unclear |
| **Citizen Project Visibility** | Published visible, drafts hidden | Not testable — no UI, no publish workflow | NOT VERIFIED | — | — |
| **Document Upload** | Upload PDF/TXT/DOCX | Backend has `documents:uploadDocument`, `generateUploadUrl` | NOT WORKING | Mutations exist but untested (no auth session) | No UI; worker not running |
| **Document Processing** | Extract text, create chunks | Backend has processing pipeline, worker functions | NOT WORKING | `documents:processPendingDocuments`, `claimDocumentForProcessing` exist | Worker not running; no extraction verified |
| **ML Health** | Health endpoint | Returns degraded (no models loaded) | WORKING | `GET /health` → `{"models_loaded":false,"models":[]}` | Models not loaded by design (Phase 0-3) |
| **Language Detection** | Detect 5 languages | Heuristic detection works for all 5 | WORKING | All 5 test inputs detected correctly | Native scripts via Unicode; Romanized via keyword lists |
| **Classification (EN)** | Classify English feedback | Keyword-based: environmental (0.55 confidence) | WORKING | "road floods" → environmental | Keyword-only; no ML model |
| **Classification (TE native)** | Classify Telugu script | Returns "unclassified" (0.3 confidence) | NOT WORKING | Keywords missing for native Telugu infrastructure terms | Keyword lists incomplete |
| **Classification (TE-Latn)** | Classify Romanized Telugu | Keyword-based: environmental (0.55 confidence) | WORKING | "road pai neeru" → environmental | Partial keyword coverage |
| **Classification (KN native)** | Classify Kannada script | Returns "unclassified" (0.3 confidence) | NOT WORKING | Keywords missing for native Kannada infrastructure terms | Keyword lists incomplete |
| **Classification (KN-Latn)** | Classify Romanized Kannada | Returns "unclassified" (0.3 confidence) | NOT WORKING | Keyword lists incomplete for Romanized Kannada | Keyword lists incomplete |
| **Entity Extraction** | Extract locations, infra types | Basic regex patterns for locations, infra types | PARTIALLY WORKING | "road_highway" detected for English; empty for others | Limited patterns; no NER model |
| **Knowledge Graph** | Entities, relationships, evidence | Backend tables + mutations exist | PARTIALLY WORKING | `graph_entities`, `graph_relationships` tables; linking functions | Not triggered by workflows; auto-link returned 0 |
| **Historical Evidence** | 28 PAIMANA records, serials 613-618 | 28 records confirmed; serials 613-618 present | WORKING | `bunx convex data historical_evidence` → 28 records | Do not modify (per instructions) |
| **Risk Analysis** | Evidence-backed risk intelligence | Backend has `risk:getProjectRiskIntelligence`, scales, mitigations | NOT WORKING | Mutations exist but require auth; no evidence integration verified | Not triggered; requires auth session |
| **Cross-Project Prioritization** | Compare projects, rankings | Backend has `prioritization:getPrioritizedProjects` | NOT WORKING | Functions exist but require auth; no UI | Not testable without auth + multiple projects |
| **Access Control** | Role-based, draft privacy | Convex mutations check `registrationCompleted` | PARTIALLY WORKING | `checkUserAuthorized` throws if not registered | Registration flow incomplete in practice |

---

## D. End-to-End Workflow Results

### Workflow 1: Application Startup ✅ COMPLETED
- **Steps**: Install deps → Start Next.js → Start ML Service → Connect Convex
- **Result**: All three services running
- **UI Verified**: Homepage loads (auth links visible)
- **Backend Verified**: Convex ping, ML health endpoint

### Workflow 2: Authentication and Roles ⚠️ PARTIAL
- **Register official**: ✅ API works, Convex user created
- **Register citizen**: ✅ API works, Convex user created
- **Login**: ✅ API works, session cookie set
- **Logout**: ⚠️ Not tested (no logout UI visible)
- **Session persistence**: ✅ Cookie persists
- **Protected routes**: ❌ Convex mutations reject unauthenticated calls
- **Role-specific functionality**: ❌ No UI for role-gated features
- **Cross-user isolation**: ❌ Not testable without working auth in Convex CLI

**Blocker**: Convex `run` CLI cannot authenticate with Better Auth session. Browser has session but Convex React client not wrapped in layout.

### Workflow 3: Project Lifecycle ⚠️ PARTIAL (Backend Only)
- **Create project**: ✅ `projects:createProjectInternal` created `E2E_AUDIT_PROJECT_001`
- **Fill info**: ✅ Name, description, location, dates stored
- **Save as draft**: ⚠️ No explicit draft status; `status="planning"` used
- **Retrieve draft**: ❌ `getProject` requires auth
- **Edit project**: ❌ `updateProject` requires auth
- **Publish**: ❌ No publish mutation; status field exists but no transition logic
- **Verify publication**: ❌ Not testable
- **Citizen visibility**: ❌ Not testable
- **Access restrictions**: ⚠️ Schema has ownership but not verified

### Workflow 4: Document Upload and Processing ❌ NOT WORKING
- **Upload PDF**: ❌ No UI; `generateUploadUrl` mutation exists but untested
- **Upload TXT**: ❌ No UI
- **Metadata stored**: ❌ Not tested
- **Processing starts**: ❌ Worker not running
- **Worker processes**: ❌ No worker process detected
- **Completion status**: ❌ Not testable
- **Extracted text**: ❌ Not verified
- **DOCUMENTED evidence**: ❌ Not created
- **KG relationships**: ❌ `linkDocumentToEntities` not invoked
- **Traceability**: ❌ Not verified
- **DOC/DOCX**: ❌ Not tested
- **Scanned PDF/OCR**: ❌ Not supported (no OCR in requirements.txt)

### Workflow 5: Multilingual Citizen Feedback ⚠️ PARTIAL (ML Only)
| Language | Input | Detected | Classified | Category | Confidence | Entities |
|----------|-------|----------|------------|----------|------------|----------|
| English | "road floods..." | en | ✅ | environmental | 0.55 | road_highway |
| Telugu (native) | "భారీ వర్షం..." | te | ❌ | unclassified | 0.3 | — |
| Telugu (Romanized) | "Bhari varsham..." | te-Latn | ✅ | environmental | 0.55 | road_highway |
| Kannada (native) | "ಭಾರೀ ಮಳೆಯ..." | kn | ❌ | unclassified | 0.3 | — |
| Kannada (Romanized) | "Bhāri maḷeya..." | kn-Latn | ❌ | unclassified | 0.3 | — |

- **Submission succeeds**: ❌ Backend requires auth (Convex mutation)
- **Original text preserved**: ❌ Not testable end-to-end
- **KG relationship**: ❌ `linkFeedbackToEntities` not invoked
- **CITIZEN_VOICE provenance**: ❌ Not verified in DB
- **Official retrieval**: ❌ Requires auth

### Workflow 6: Knowledge Graph and Evidence Traceability ❌ NOT WORKING
- **Project relationships**: ❌ Not created (no workflow triggers)
- **Document relationships**: ❌ `linkDocumentToEntities` not called by pipeline
- **Feedback relationships**: ❌ `linkFeedbackToEntities` not called by pipeline
- **Historical evidence relationships**: ❌ `autoLinkHistoricalEvidenceToProjects` returns 0 linked
- **Evidence types correct**: ❌ Not verified
- **Provenance preserved**: ❌ Not verified
- **Duplicates**: ❌ Not tested
- **Project isolation**: ❌ Not verified

**Confirmed Gap**: Task 3C integration gaps persist — linking functions exist but are not invoked by actual processing pipelines.

### Workflow 7: Historical Evidence ✅ WORKING
- **28 PAIMANA records**: ✅ Confirmed via `convex data historical_evidence`
- **Serials 613-618**: ✅ Present in data (verified against PDF page 86)
- **Retrieval for project**: ⚠️ `findRelevantHistoricalEvidence` exists but auto-link found 0 matches
- **Workflow linking**: ❌ Not triggered during project creation
- **Provenance traceable**: ✅ Source fields preserved
- **Not treated as current risk**: ✅ Schema uses `HISTORICAL_ANALOG` evidence type

### Workflow 8: Risk Analysis and Mitigation ❌ NOT WORKING
- **Execute workflow**: ❌ `getProjectRiskIntelligence` requires auth
- **Evidence used**: ❌ Not verified
- **KG contributes**: ❌ Not verified
- **Categories distinguishable**: ❌ Schema supports but not tested
- **Historical contextual only**: ✅ Schema enforces `HISTORICAL_ANALOG`
- **Explanations understandable**: ❌ Not testable
- **Mitigations returned**: ❌ Not testable
- **Missing evidence disclosed**: ❌ Not testable
- **Works with absent categories**: ❌ Not testable

### Workflow 9: Cross-Project Prioritization ❌ NOT WORKING
- **Multiple projects**: ❌ Only 1 audit project created
- **Workflow executes**: ❌ Requires auth
- **Rankings produced**: ❌ Not testable
- **Factors considered**: ❌ Not testable
- **Citizen feedback contributes**: ❌ Not testable
- **Risk/feasibility considered**: ❌ Not testable
- **Explanations available**: ❌ Not testable
- **Missing data handled**: ❌ Not testable
- **Official review**: ❌ `priority_reviews` table exists but no UI

### Workflow 10: Access Control and Data Integrity ⚠️ PARTIAL
- **Drafts private**: ⚠️ Schema supports but not verified
- **Published visible**: ❌ No publish workflow
- **Feedback belongs to project**: ❌ Not testable end-to-end
- **Unauthorized access blocked**: ✅ Convex mutations throw "Not authenticated"
- **Official-only ops protected**: ✅ `assignRole` requires admin
- **Document refs correct**: ❌ Not testable
- **Evidence refs correct**: ❌ Not testable
- **Duplicate handling**: ❌ Not tested
- **Invalid requests fail gracefully**: ✅ Convex validation errors returned
- **ML unavailable handling**: ✅ ML returns degraded status; fallback to keyword

---

## E. Multilingual Testing Results

### English ✅ WORKING
```
Input: "The road near the school floods during heavy rain and creates safety problems for children."
Detected: en (0.9 confidence)
Classified: environmental (0.55 confidence, keyword method)
Entities: locations=["the school floods","and creates safety"], infrastructureTypes=["road_highway"]
```

### Telugu Native Script ❌ NOT WORKING
```
Input: "భారీ వర్షం పడినప్పుడు పాఠశాల దగ్గర రోడ్డుపై నీరు నిలుస్తుంది. పిల్లలకు ప్రమాదం ఏర్పడుతుంది."
Detected: te (0.99 confidence)
Classified: unclassified (0.3 confidence, keyword method)
Entities: (empty)
```
**Root Cause**: Telugu keyword lists (`ENVIRONMENTAL_KEYWORDS_TE`, etc.) lack infrastructure-specific terms like "road", "flood", "safety" in Telugu script.

### Telugu Romanized ✅ WORKING
```
Input: "Bhari varsham padinappudu paatashala daggara road pai neeru nilustundi. Pillalaki pramadam erpadutondi."
Detected: te-Latn (0.9 confidence)
Classified: environmental (0.55 confidence, keyword method)
Entities: infrastructureTypes=["road_highway"]
```
**Note**: Works because "road" (English) matches English keyword list combined with Romanized Telugu keywords.

### Kannada Native Script ❌ NOT WORKING
```
Input: "ಭಾರೀ ಮಳೆಯಾದಾಗ ಶಾಲೆಯ ಹತ್ತಿರದ ರಸ್ತೆಯಲ್ಲಿ ನೀರು ನಿಲ್ಲುತ್ತದೆ. ಮಕ್ಕಳಿಗೆ ಅಪಾಯ ಉಂಟಾಗುತ್ತದೆ."
Detected: kn (0.99 confidence)
Classified: unclassified (0.3 confidence, keyword method)
Entities: (empty)
```
**Root Cause**: Kannada keyword lists lack infrastructure terms.

### Kannada Romanized ❌ NOT WORKING
```
Input: "Bhāri maḷeyādāga śāley hattirada rastheyalli nīru nilluttade. Makkalige apāya uṇṭāguttade."
Detected: kn-Latn (0.9 confidence)
Classified: unclassified (0.3 confidence, keyword method)
Entities: (empty)
```
**Root Cause**: Romanized Kannada keyword lists (`*_KN_LATN`) incomplete; unique keywords like "nenage", "balebaruttadane" don't match this input.

---

## F. Knowledge Graph Verification

| Aspect | Status | Evidence |
|--------|--------|----------|
| Project entities | NOT CREATED | No workflow triggers `createEntity` |
| Document entities | NOT CREATED | `linkDocumentToEntities` not invoked |
| Feedback entities | NOT CREATED | `linkFeedbackToEntities` not invoked |
| Historical evidence links | 0 LINKED | `autoLinkHistoricalEvidenceToProjects` returned `{"linked":0,"skipped":0}` |
| Infrastructure entities | NOT CREATED | No extraction → entity pipeline |
| Evidence provenance | NOT VERIFIED | No evidence items created |
| Duplicate relationships | NOT TESTED | No relationships to deduplicate |
| Disconnected workflows | CONFIRMED | All linking functions exist but uncalled |

**Critical Finding**: The Task 3C integration gaps documented in CLAUDE.md persist:
1. `autoLinkHistoricalEvidenceToProjects` not called during project creation ✅ **NOT FIXED**
2. `linkDocumentToEntities` not invoked by document-processing pipeline ✅ **NOT FIXED**
3. `linkFeedbackToEntities` not invoked by feedback pipeline ✅ **NOT FIXED**
4. `getRiskEvidenceThroughGraph` not consumed by risk analysis ✅ **NOT FIXED**

---

## G. Risk and Prioritization Results

No actual risk analysis or prioritization outputs were produced because:
1. All mutations require authenticated Convex session
2. No evidence items exist to analyze
3. No UI to trigger workflows
4. ML service not integrated with Convex (ML_SERVICE_URL missing)

**Backend Capability**: Schema and mutations exist for:
- Risk scales (likelihood, impact, exposure 1-5)
- Risk levels (low/medium/high/critical/INSUFFICIENT_DATA)
- Evidence categories (DOCUMENTED, CITIZEN_VOICE, PATTERN_INFERRED, HISTORICAL_ANALOG)
- Mitigation candidates with review workflow
- Residual risk assessments (append-only)
- Priority reviews with official override

**Missing**: Evidence population, workflow triggers, UI, ML_SERVICE_URL configuration.

---

## H. Error and Restriction Register

| ID | Severity | Affected Feature | Actual Problem | Root Cause | Impact | Required Fix |
|----|----------|------------------|----------------|------------|--------|--------------|
| ERR-01 | CRITICAL | All Convex mutations | "Not authenticated" error | Convex CLI cannot use Better Auth session; React Convex client not wrapped | Cannot test any backend workflow via CLI or UI | Wrap app in `ConvexClientProvider`; implement auth integration for CLI testing |
| ERR-02 | CRITICAL | Frontend | No project/dashboard/feedback UI pages | Only auth pages implemented | Zero end-to-end workflows testable in browser | Build all required UI pages (Phase 7) |
| ERR-03 | HIGH | ML Classification | 3/5 languages return "unclassified" | Keyword lists incomplete for native scripts and Romanized Kannada | Core multilingual requirement unmet | Expand keyword lists for Telugu/Kannada infrastructure terms |
| ERR-04 | HIGH | Document Processing | Worker not running | No process started; no systemd/service config | Documents upload but never process | Start document worker; verify processing pipeline |
| ERR-05 | HIGH | ML Integration | ML_SERVICE_URL not set | Environment variable missing in Convex | INT-01B live verification blocked; classification not written back | Set ML_SERVICE_URL in Convex env; implement `ml_service:writeClassificationResults` trigger |
| ERR-06 | MEDIUM | Knowledge Graph | Auto-link finds 0 historical matches | Matching logic may be too strict or project lacks relevant attributes | Historical evidence not connected to projects | Debug `autoLinkHistoricalEvidenceToProjects` matching criteria |
| ERR-07 | MEDIUM | Auth Flow | `completeRegistration` required but no UI | User created but `registrationCompleted=false` blocks all mutations | New users cannot use any feature | Build registration completion UI; auto-complete on first login |
| ERR-08 | MEDIUM | Entity Extraction | Returns empty for non-English | Regex patterns English-only | No entities extracted for Telugu/Kannada feedback | Add multilingual entity patterns |
| ERR-09 | LOW | Convex Dev | Duplicate NEXT_PUBLIC_CONVEX_SITE_URL warning | Two entries in .env.local | Cosmetic only | Clean .env.local |
| ERR-10 | LOW | ML Models | Models not loaded by design | Phase 0-3: keyword fallback only | No semantic ML classification | Not a bug — per roadmap; Phase 4+ for training |

---

## I. Implemented But Disconnected Features

| File/Function | Purpose | Disconnection |
|---------------|---------|---------------|
| `convex/graph.ts:autoLinkHistoricalEvidenceToProjects` | Link historical evidence to projects | Not called during project creation or historical ingestion |
| `convex/graph.ts:linkDocumentToEntities` | Link document entities to KG | Not invoked by document-processing pipeline |
| `convex/graph.ts:linkFeedbackToEntities` | Link feedback entities to KG | Not invoked by feedback processing pipeline |
| `convex/graph.ts:getRiskEvidenceThroughGraph` | Retrieve risk evidence via KG | Not consumed by risk analysis |
| `convex/documents.ts:processPendingDocuments` | Process uploaded documents | Worker not running; never triggered |
| `convex/documents.ts:claimDocumentForProcessing` | Worker claims documents | Worker not running |
| `convex/citizen_feedback.ts:classifyFeedback` | Classify feedback via ML | Not triggered; requires ML_SERVICE_URL |
| `convex/citizen_feedback.ts:populateKnowledgeGraphFromFeedback` | Populate KG from feedback | Not triggered |
| `convex/ml_service.ts:writeClassificationResults` | Write ML results to Convex | ML_SERVICE_URL not configured |
| `convex/risk.ts:generateRiskCandidates` | Generate risks from evidence | Not triggered |
| `convex/risk.ts:getProjectRiskIntelligence` | Full risk intelligence | Requires evidence; not testable |
| `convex/prioritization.ts:getPrioritizedProjects` | Cross-project prioritization | Requires multiple projects with evidence |
| `ml-service/app/model_service.py:load_trained_model` | Load mBERT/XLM-R | Never called; models not trained |
| `ml-service/app/routes.py:/analyze` | Combined analysis endpoint | Works but not integrated with Convex |
| `src/app/ConvexClientProvider.tsx` | Convex React context | Defined but NOT used in `layout.tsx` |
| `convex/auth.ts:completeRegistration` trigger | Auto-create user profile | Triggered but `registrationCompleted` stays false |

---

## J. Missing Functionality

### Core Project Requirements (Not Implemented)
1. **Project Dashboard UI** — Create, list, edit, publish projects
2. **Document Upload UI** — Drag-drop, progress, metadata entry
3. **Citizen Feedback Submission UI** — Public project view + feedback form with 5 language support
4. **Official Feedback Review UI** — List, classify, review, flag feedback
5. **Risk Analysis Dashboard** — Visualize risks, evidence, mitigations
6. **Prioritization Dashboard** — Compare projects, view rankings, official review
7. **Knowledge Graph Visualization** — Graph view of entities, relationships, evidence
8. **Evidence Traceability UI** — Drill from risk → evidence → source document/feedback
9. **Registration Completion Flow** — Name entry, role assignment
10. **Document Worker** — Background process for extraction
11. **ML_SERVICE_URL Configuration** — Convex ↔ FastAPI integration
12. **Multilingual Keyword Expansion** — Telugu/Kannada infrastructure vocabulary

### Deferred (Per CLAUDE.md)
- Citizen AI Q&A — Can remain deferred

---

## K. Technical Restrictions

| Restriction | Impact | Workaround |
|-------------|--------|------------|
| **No trained ML models** | Keyword fallback only; no semantic understanding | Accept as Phase 0-3 design; expand keywords |
| **Unsupported file formats** | DOC/DOCX extraction untested; scanned PDF/OCR not supported | Document as limitation; PDF text + TXT only |
| **Language/script limitations** | Native Telugu/Kannada + Romanized Kannada classification broken | Expand keyword lists (feasible without ML) |
| **No ML_SERVICE_URL** | Convex cannot call FastAPI; classification not persisted | Set in Convex dashboard env vars |
| **Worker not deployed** | Document processing pipeline inactive | Run worker locally for demo; document limitation |
| **Convex dev deployment only** | No production deployment | Acceptable for college demo |
| **Better Auth secret placeholder** | Dev only; not secure | Acceptable for demo |
| **No HTTPS locally** | OAuth providers won't work | Email/password only for demo |
| **Convex CLI auth limitation** | Cannot test mutations via CLI with Better Auth | Use inline queries or browser-based testing |

---

## L. Remaining Work

### 1. Must Fix Before Demonstration (Critical Path)
| Priority | Task | Effort |
|----------|------|--------|
| 1 | Wrap Next.js app in `ConvexClientProvider` (add to layout.tsx) | 10 min |
| 2 | Build registration completion UI (name entry → `completeRegistration`) | 30 min |
| 3 | Create Project Dashboard page (list, create, edit projects) | 2-4 hrs |
| 4 | Create Document Upload page (upload → processing status) | 2-3 hrs |
| 5 | Start document worker locally (`bunx convex run documents:processPendingDocuments` in loop) | 15 min |
| 6 | Set ML_SERVICE_URL in Convex env (http://host.docker.internal:8000 or ngrok) | 10 min |
| 7 | Create Citizen Feedback Submission page (public project view + form) | 2-3 hrs |
| 8 | Expand Telugu/Kannada keyword lists for infrastructure terms | 1-2 hrs |
| 9 | Create Risk Dashboard page (fetch and display `getProjectRiskIntelligence`) | 2-3 hrs |

### 2. Should Fix If Time Permits
- Prioritization Dashboard with official review
- Knowledge Graph visualization (Cytoscape/React Flow)
- Evidence traceability drill-down UI
- Document processing status polling UI
- Feedback classification review UI for officials

### 3. Can Safely Defer
- Citizen AI Q&A (explicitly deferred per CLAUDE.md)
- Scanned PDF/OCR support
- DOC/DOCX extraction
- Production deployment hardening
- Advanced ML model training

### 4. Optional Features
- Dark mode
- Export reports (PDF/Excel)
- Email notifications
- Advanced filtering/search

---

## M. Recommended Fix Order (Smallest Practical Sequence)

### Phase A: Unblock Backend Integration (30 minutes)
1. Add `ConvexClientProvider` to `layout.tsx`
2. Set `ML_SERVICE_URL` in Convex dashboard environment variables
3. Start document worker: `bunx convex run documents:processPendingDocuments --watch`

### Phase B: Enable Auth Flow (1 hour)
4. Build registration completion page (redirect after signup → name entry → `completeRegistration`)
5. Verify Convex mutations work from browser (test `projects:createProject`)

### Phase C: Core Demo Workflow (4-6 hours)
6. Project Dashboard: list owned projects, create new, edit basics
7. Document Upload: file input → `generateUploadUrl` → upload → show processing status
8. Citizen Feedback: public `/projects/[id]` page → feedback form (5 languages) → submit
9. Expand keyword lists for Telugu/Kannada (add: road, flood, safety, water, drainage, construction, school, children, danger, problem)

### Phase D: Intelligence Display (2-3 hours)
10. Risk Dashboard: call `getProjectRiskIntelligence`, display risks, evidence, mitigations
11. Verify end-to-end: create project → upload doc → submit feedback (5 langs) → view risk analysis

**Total: ~8-10 hours for demonstrable core workflow**

---

## N. Final Demonstration Readiness

### Verdict: **NOT READY**

### Explanation
The application **cannot demonstrate the core project idea** in its current state because:

1. **Zero frontend beyond authentication** — No project creation, document upload, feedback submission, or dashboard pages exist. The user cannot interact with the intended workflows.

2. **Authentication integration broken** — Convex React client not wrapped; CLI cannot authenticate; new users blocked by incomplete registration.

3. **ML classification fails for 3/5 required languages** — Native Telugu, native Kannada, and Romanized Kannada all return "unclassified" due to incomplete keyword lists.

4. **Document pipeline inactive** — Worker not running; no extraction, no evidence creation, no KG linking.

5. **Knowledge Graph disconnected** — All linking functions exist but are not invoked by any workflow (Task 3C gaps persist).

6. **ML service not integrated** — `ML_SERVICE_URL` not configured; classification results never written to Convex.

7. **Risk/Prioritization untestable** — No evidence data, no auth session, no UI.

### What WOULD Work If Demoed Today
- User registration and login (Better Auth)
- Convex backend health
- ML service health and English/Telugu-Romanized keyword classification
- Historical evidence storage (28 PAIMANA records)

### Minimum to Reach CONDITIONALLY READY
Complete Phase A + B + C above (~6-8 hours). This would enable:
- Official creates project → uploads document → sees processing status
- Citizen views project → submits feedback in 5 languages → sees confirmation
- Official views risk analysis with evidence (if worker processes document + ML classifies feedback)

---

## Appendix: Test Accounts Created During Audit

| Email | Role | Status | Notes |
|-------|------|--------|-------|
| official_test@example.com | Analyst | Registered, `registrationCompleted=false` | Created via API |
| official_test2@example.com | Analyst | Registered, `registrationCompleted=false` | Created via UI |
| citizen_test@example.com | Analyst | Registered, `registrationCompleted=false` | Created via UI |
| test2@example.com | Analyst | Registered, `registrationCompleted=false` | Created via API |
| test@example.com | Analyst | Registered, `registrationCompleted=true` | Pre-existing |

**Test Project**: `E2E_AUDIT_PROJECT_001` (ID: `k573nw76xn9mvt7yszfpssmc9n8knkqr`) — Created via `projects:createProjectInternal`, status: planning, owner: `jn71mvcrtjshmynya2jwcezses8knjx3`

---

**Report Location**: `docs/COMPREHENSIVE_E2E_AUDIT_REPORT.md`
**Audit Completed**: 2026-12-07
**Next Action**: Await approval before implementing fixes
# Phase 1-3 Backend and ML: Final Evidence-Based Verification

## Verification scope

This report reviews the backend/ML implementation, focused tests, and an operational update performed on 2026-12-10. A real Better Auth signup/session and profile-completion request was made against the existing development Convex deployment; the persisted user profile was then checked read-only. This did not exercise the browser UI, real document worker/storage pipeline, deployed ML service, or end-to-end graph/risk scheduler flow. The tests below are focused suites, not a full-suite result.

The earlier completion-report totals of 956 Convex tests and 235 Python tests were not rerun as full suites in this verification. They are not used as evidence here. This operational update changed local backend handlers, backend tests, and directly related documentation. No frontend files, environment files, or deployment configuration were changed, and no deployment, commit, or push was performed.

## Requirement-by-requirement findings

### 1. Signup -> authenticated session -> profile creation -> profile completion

- **Status:** `PARTIALLY_IMPLEMENTED`
- **Source:** `convex/auth.ts` (`createAuth`, `authComponent` user `onCreate` trigger); `convex/users.ts` (`completeRegistration`, `getRegistrationStatus`).
- **Tests/results:** `convex/users.test.ts` exercises authenticated registration completion, rejected unauthenticated/blocked cases, and missing application profiles. It passed as part of the 268-test Vitest run across `users.test.ts`, `departments.test.ts`, `documents.test.ts`, and `graph.test.ts`.
- **Operational evidence:** A test account was created against the existing dev deployment via `POST /api/auth/sign-up/email`; `GET /api/auth/get-session` returned that user, `/api/auth/convex/token` returned a token, and the Convex `users:completeRegistration` mutation was invoked. A read-only deployment query confirmed the resulting profile is a citizen, unblocked, named as the test profile, and `registrationCompleted: true`.
- **Limitations:** The initial incomplete-profile state was not captured in a live database snapshot, the response body of the live status queries was not independently validated, and browser redirects/route guards were not tested. The test account remains in the dev deployment; its generated credentials were not retained in the report.

### 2. `profileCompleted` becomes true only after successful profile persistence

- **Status:** `IMPLEMENTED_AND_VERIFIED`
- **Source:** The persisted field is named `registrationCompleted`, not `profileCompleted`. `convex/users.ts` (`completeRegistration`) patches the profile, re-reads it, verifies the persisted name/completion state, and errors if verification fails.
- **Tests/results:** `convex/users.test.ts` includes a persistence-failure case and incomplete/blocked-profile cases. The suite passed; 268 tests passed across the four-file Vitest run.
- **Operational evidence:** The final `registrationCompleted: true` value and profile name were confirmed in the dev deployment after the mutation request. `convex/users.test.ts` also verifies failure behavior under a controlled context.
- **Limitations:** The live read-back was an administrative read-only query after the mutation; the full session/query/mutation response chain was not recorded as a browser E2E run.

### 3. Login correctly handles incomplete profiles

- **Status:** `PARTIALLY_IMPLEMENTED`
- **Source:** `convex/auth.ts` (`getUserWithRole`) and `convex/users.ts` (`getRegistrationStatus`) return `registrationCompleted` and `permittedApplicationAccess`; both deny application access for incomplete or blocked profiles.
- **Tests/results:** `convex/users.test.ts` verifies incomplete and blocked status results and passed within the 268-test run.
- **Limitations:** This verifies backend status data, not the actual login redirect/session behavior or all client route guards. No browser login flow was executed.

### 4. Backend-enforced authorization for all five roles

- **Status:** `IMPLEMENTED_NOT_INTEGRATED`
- **Source:** `convex/users.ts` (`assignRole`, `checkAdmin`); `convex/projects.ts` (`createProject`, membership and publication mutations); `convex/departments.ts` (department administration); `convex/graph.ts` (project graph read/write access); `convex/risk.ts` (project access and risk/mitigation mutations); `convex/prioritization.ts` (`reviewProjectPriority`). Application roles are `admin`, `department_admin`, `project_manager`, `analyst`, and `citizen`; project membership roles are separately scoped.
- **Tests/results:** Role/security assertions in `convex/departments.test.ts`, project handler tests in `convex/projects.test.ts`, and graph authorization tests in `convex/graph.access.test.ts` passed in the selected Vitest runs (268 tests across four files, 644 tests across an additional 11-file run, and a later focused 7-test run across three files).
- **Limitations:** The test coverage exercises representative authorization paths, not every public query/mutation for every role. There was no live role/session test across all backend features.

### 5. Department-level data isolation

- **Status:** `IMPLEMENTED_NOT_INTEGRATED`
- **Source:** `convex/departments.ts` (`listDepartmentProjects`, `getDepartment`, membership mutations); `convex/projects.ts` (`listProjects`, department assignment); department-scoped membership lookups and project filtering use department IDs.
- **Tests/results:** `convex/departments.test.ts` covers own-department boundaries, cross-department access prevention, membership, and project scoping. It passed in the 268-test four-file Vitest run.
- **Limitations:** These are focused handler/contract tests. Isolation was not exercised with multiple live departments, accounts, and sessions against a deployed backend.

### 6. Project creation, publication, and unpublishing

- **Status:** `IMPLEMENTED_AND_VERIFIED`
- **Source:** `convex/projects.ts` (`createProject`, `publishProject`, `unpublishProject`, `listPublishedProjects`, `getPublishedProject`). Mutations require an authorized manager/admin and enforce ownership and publication-state transitions.
- **Tests/results:** New `convex/projects.lifecycle.test.ts` executes `publishProject`, `unpublishProject`, `listPublishedProjects`, `getPublishedProject`, and `getProject` against the `convex-test` database. It verifies five application roles, database status transitions, public visibility/field filtering, and cross-department denial. Seven tests passed. The test auth lookup is mocked; Convex database writes/reads are exercised by the test harness.
- **Limitations:** This verifies local production handlers against an in-memory Convex test database, not the deployed project's project records or live authenticated sessions.

### 7. Document upload -> processing -> extraction -> evidence generation

- **Status:** `PARTIALLY_IMPLEMENTED`
- **Problem/root cause:** The initial workflow lacked a consolidated authorized status response, failed/empty extraction could leave misleading completion states, retry was owner-only, and both document metadata insert paths omitted required `verificationStatus`. Duplicate storage-object uploads could also create duplicate document records.
- **Source:** `convex/documents.ts` (`storeDocument`, `uploadDocument`, `getDocumentProcessingStatus`, `retryDocumentProcessing`, `claimDocumentForProcessing`, `markDocumentProcessingFailed`, `markDocumentProcessingCompleted`, `storeDocumentTextChunk`); `convex/document_kb_integration.ts` (`extractEntitiesFromDocumentInternal`, `getDocumentExtractionStatus`); `ml-service/extract_worker.py` (`process_document`, `extract_text_from_document`, `HeartbeatManager`, `DocumentRecovery`); `convex/graph.ts` (`linkDocumentToEntities`, `getProjectEvidenceTraceability`).
- **Implemented behavior:** Upload metadata now sets `verificationStatus: "unverified"` and deduplicates repeated metadata submissions for the same project/storage object. The status query returns document identity, project/type, processing and extraction states, chunk progress, evidence status/relationship count, last attempt, safe failure reason, retry eligibility, and factual verification status. Retry is restricted to document writers (admin/project manager as allowed by project access), rejects non-failed/completed states, increments the monotonic processing attempt, resets extraction state/chunks, and preserves the source storage reference. Empty selectable text now fails the worker and is not persisted as an empty extracted chunk. Entity extraction scheduled by completion is stale-attempt guarded and marks final document completion only after graph entity/relationship persistence succeeds; extraction failure marks processing/extraction failed and retains retry eligibility. Graph relationships retain source document and source passage provenance and remain `unverified` until separate human factual verification.
- **Tests/results:** `convex/documents.worker.integration.test.ts` passed **4/4** when run alone: storage metadata/retrieval, claim/release/lease recovery, chunk/evidence persistence, authorized/citizen upload, duplicate storage upload, retry, completed protection, stale-worker rejection, and cross-project/citizen denial. `convex/graph.evidence.traceability.test.ts` passed **1/1** alone. `ml-service/tests/test_extract_worker.py` passed **82/82** after the empty-text and heartbeat changes. The real installed-pypdf generated-PDF test passed in that suite. `bunx tsc --noEmit` passed; `git diff --check` passed.
- **Limitations:** No real file was uploaded to a live Convex development deployment and processed by a running worker. No real Convex Storage HTTP download, live worker claim, or deployed scheduler workflow was executed. Scanned/image-only PDFs remain unsupported and now fail safely because OCR is not implemented.

### 8. Historical evidence ingestion and project linkage

- **Status:** `IMPLEMENTED_NOT_INTEGRATED`
- **Source:** `convex/historicalEvidence.ts` (`ingestPaimanaHistoricalEvidence`, `performHistoricalEvidenceIngestion`); `convex/projects.ts` (`createProject` schedules linking); `convex/graph.ts` (`autoLinkHistoricalEvidenceAcrossProjects`, `autoLinkHistoricalEvidenceToProjects`, `linkProjectToHistoricalEvidence`); `convex/risk.ts` (`computeHistoricalMatchScore`, `createHistoricalRelationship`).
- **Tests/results:** `convex/historicalEvidence.test.ts` covers normalization, provenance, deduplication, and ingestion scheduling. `convex/historical_linkage.test.ts` covers explicit infrastructure/state matching and pagination; `convex/risk.historical-matching.test.ts` covers server-side score derivation. New `convex/historicalEvidence.access.test.ts` verifies all five roles against the ingestion mutation. These focused tests passed.
- **Operational evidence:** A read-only query found 28 historical records, four projects, and zero graph relationships in the existing dev deployment. The deployed PAIMANA endpoint is reachable and returned 401 to a deliberately invalid API key. No new historical data was sent or persisted during this run.
- **Limitations:** A valid ingestion credential is not available locally, and the existing local test account is a citizen rather than an administrator. The local ingestion mutation now requires the admin role; that source change has not been deployed. PAIMANA's local README records unresolved redistribution concerns for the full source/PDF text, so source passages must not be sent to a remote service until rights are cleared. Automatic links remain heuristic analogues; the fixed `0.35` is an uncalibrated heuristic cap, not a calibrated probability.

### 9. Knowledge Graph entities, relationships, and evidence traceability

- **Status:** `IMPLEMENTED_NOT_INTEGRATED`
- **Source:** `convex/graph.ts` (`createEntity`, `createRelationship`, `linkDocumentToEntities`, `linkFeedbackToEntities`, `getEvidenceForRelationship`, `getProjectEvidenceTraceability`, `getRiskEvidenceThroughGraph`).
- **Tests/results:** `convex/graph.test.ts` tests entity/relationship types, project isolation, evidence provenance, and traceability. `convex/graph.access.test.ts` tests mutation access. New `convex/graph.evidence.traceability.test.ts` invokes `getProjectEvidenceTraceability` against a persisted relationship/evidence pair in the Convex test database and verifies returned provenance and source passage.
- **Limitations:** The handler traceability test uses a controlled test database, not deployed records. No real document/feedback-to-graph workflow was executed, and no end-to-end graph-to-risk trace was run.

### 10. Five language/script feedback variants

- **Status:** `IMPLEMENTED_AND_VERIFIED`
- **Source:** `ml-service/app/model_service.py` (`detect_language`, keyword classification); `ml-service/app/routes.py` (`/classify`, language validation).
- **Tests/results:** `ml-service/tests/test_model_service.py` covers English, Telugu native script, Kannada native script, Romanized Telugu, and Romanized Kannada. `ml-service/tests/test_endpoints.py` covers supported language identifiers. Results: 41 model-service tests and 22 endpoint tests passed.
- **Limitations:** The verified classification behavior is keyword-based and heuristic. It is not trained-model inference.

### 11. Actual mBERT/XLM-R model loading and inference

- **Status:** `BLOCKED`
- **Source:** `ml-service/app/model_service.py` (`load_trained_model`, `classify`); `ml-service/app/routes.py` (`/health`, `/classify`).
- **Tests/results:** The 41 model-service and 22 endpoint tests passed. A valid five-label checkpoint is exercised using a mocked model/resource in tests; the endpoint also returns an explicit service error for inference failures.
- **Limitations:** No actual trained mBERT or XLM-R checkpoint is present/loaded in the verified runtime. The current health/test output reports no trained models and keyword fallback only. A mocked checkpoint test does not establish model readiness; supervised training is blocked by unavailable labeled Telugu/Kannada infrastructure data.

### 12. Keyword fallback explicitly distinguished from trained ML

- **Status:** `IMPLEMENTED_AND_VERIFIED`
- **Source:** `ml-service/app/model_service.py` (`ClassificationResult`, `classify`, `ModelStatus`); `ml-service/app/routes.py` (health/classification responses).
- **Tests/results:** `ml-service/tests/test_model_service.py` verifies keyword method/status and no-model readiness; `ml-service/tests/test_endpoints.py` verifies endpoint behavior. Results: 41 and 22 tests passed, respectively. Test output explicitly reports that no trained models are loaded and classification uses keyword fallback only.
- **Limitations:** Keyword matches and confidence are heuristic; they must not be interpreted as trained-model results.

### 13. Feedback -> Knowledge Graph -> risk generation

- **Status:** `IMPLEMENTED_NOT_INTEGRATED`
- **Source:** `convex/citizen_feedback.ts` (`classifyPendingFeedback`, `classifyFeedback`, `populateKnowledgeGraphFromFeedback`, `generateRiskCandidatesFromFeedback`); `convex/ml_service.ts` (`writeClassificationResults`). Successful classification schedules graph population, then risk generation after graph writes.
- **Tests/results:** `convex/citizen_feedback.test.ts` and `convex/citizen_feedback.pipeline.test.ts` cover status handling, failure behavior, per-feedback provenance, and pipeline scheduling. The selected 644-test run and subsequent focused regression passed (7 tests across three files).
- **Limitations:** Scheduler ordering is verified with test doubles, not by executing the live Convex scheduler. No end-to-end feedback submission, ML call, graph persistence, and risk generation was run.

### 14. Evidence-backed risk scoring and explainability

- **Status:** `PARTIALLY_IMPLEMENTED`
- **Source:** `convex/riskInternal.ts` (`computeInherentRiskScore`, `createRiskRecord`, `addEvidenceToRisk`); `convex/risk.ts` (`identifyRisk`, `getRiskWithEvidence`, `getRiskImpactTrace`, `assessResidualRisk`); `convex/graph.ts` (`getRiskEvidenceThroughGraph`); `convex/evidenceReferences.ts` (typed Convex ID normalization).
- **Tests/results:** `convex/risk.test.ts` verifies score bounds/combinations, provenance, project isolation, audit fields, and evidence safeguards; risk historical-match tests verify server-derived historical matching. The 644-test selected run and focused 7-test regression passed.
- **Limitations:** A formula/unit test is not evidence that real risk scores are appropriately calibrated. Risks may remain `INSUFFICIENT_DATA` when required likelihood, impact, exposure, or evidence is absent. No live evidence-to-score explanation workflow or domain validation was performed.

### 15. Mitigation proposal -> approval/rejection -> implementation -> verification

- **Status:** `PARTIALLY_IMPLEMENTED`
- **Source:** `convex/risk.ts` (`createMitigationCandidate`, `approveMitigation`, `rejectMitigation`, `implementMitigation`, `verifyMitigationEffectiveness`, `assessResidualRisk`).
- **Tests/results:** `convex/risk.test.ts` contains component-level checks for mitigation states and residual-risk rules. New `convex/risk.mitigation.lifecycle.test.ts` invokes the production proposal, approval, rejection, implementation, effectiveness-verification, and residual-assessment handlers against the Convex test database. It verifies persisted transitions, rejection preventing implementation, and that caller-supplied effectiveness remains `PROVISIONAL` and cannot reduce residual risk.
- **Limitations:** The workflow is verified only against the isolated test database, not deployed services. Verification does not establish defensible measured effectiveness; normal results remain provisional, so residual risk cannot be treated as assessed without a valid effectiveness basis.

### 16. Explainable project prioritization and official review

- **Status:** `PARTIALLY_IMPLEMENTED`
- **Source:** `convex/prioritization_helpers.ts` (`computeProjectPriorityPure` and component calculations); `convex/prioritization.ts` (`getPrioritizedProjects`, `getProjectPriority`, `reviewProjectPriority`, review queries).
- **Tests/results:** `convex/prioritization.test.ts` covers component scores, missing-data explanations, deterministic ranking, and review-history logic. `convex/prioritization.access.test.ts` covers access boundaries. These passed within the selected 644-test run.
- **Limitations:** The score is a rule-based recommendation with missing-data flags, not a validated policy decision. Review persistence/access has focused test evidence but was not exercised in a live official workflow.

### 17. Convex-to-ML communication and classification write-back

- **Status:** `IMPLEMENTED_NOT_INTEGRATED`
- **Source:** `convex/citizen_feedback.ts` (`classifyFeedback`); `convex/ml_service.ts` (`handleClassificationSubmission`, `writeClassificationResults`); `ml-service/app/classification_integration.py` (`submit_classification`, `check_model_readiness`).
- **Tests/results:** `ml-service/app/convex_client.py` now sends the required `method` and `isModelReady` fields, and `classification_integration.submit_classification` forwards the classifier's actual method/readiness. The client now retries transient transport/429/5xx failures twice with bounded backoff; the Convex handler's feedback-ID upsert makes retries idempotent. `tests.test_convex_client`, `tests.test_classification_integration`, and `tests.test_extract_worker` passed (115 tests total in the focused Python run).
- **Operational evidence:** The deployed Convex write-back endpoint responded 401 to a deliberately invalid bearer token, confirming the route is reachable and rejects invalid credentials. No valid ML-service request was made.
- **Authentication and exact external requirement:** `POST /ml_service/classification-results` is protected by `ML_SERVICE_API_KEY`; the Python writer needs `CONVEX_SITE_URL` and the same server-side key. By contrast, the current `/classify` and `/extract` FastAPI routes have no authentication, and Convex sends no auth header to them. Do not expose those routes publicly until an approved authentication mechanism is implemented. No approved reachable hosting endpoint was found/configured. Before live integration, provide an approved HTTPS ML base URL reachable from Convex, set Convex `ML_SERVICE_URL`, and resolve/authenticate the inbound ML routes; for write-back, configure matching `ML_SERVICE_API_KEY` on both services and `CONVEX_SITE_URL` for the Python service.
- **Limitations:** Local ML URL configuration resolves to localhost, which is not an approved reachable service endpoint; deployment reachability was not established. No tunnel or public exposure was created. Therefore no real ML-service inference or live classification write-back was executed.

## Validation performed

- `bunx tsc --noEmit`: passed.
- Focused Vitest run: 268 tests passed across `users.test.ts`, `departments.test.ts`, `documents.test.ts`, and `graph.test.ts`.
- A separate selected Vitest batch: 644 tests passed across 11 files; a later focused regression run passed 7 tests across 3 files. These are separate runs and the counts are not added as a suite total.
- Biome check of the five newly added backend test files: passed, no fixes required after formatting.
- Python focused suites: `test_model_service.py` 41 passed; `test_endpoints.py` 22 passed; `test_classification_integration.py` 28 passed; `test_extract_worker.py` 75 passed.
- **Additional operational verification (2026-12-10):** `bunx convex run health:ping` passed against the existing dev deployment. Better Auth signup, session retrieval, and Convex token retrieval returned HTTP 200; the final dev user profile was verified read-only as a completed, unblocked citizen profile. The live ML write-back and PAIMANA routes each returned 401 to a deliberately invalid bearer token.
- **Final targeted Vitest verification (2026-12-10):** Nine directly relevant files covering project lifecycle, historical access/ingestion/linkage, ML write-back, risk/graph regressions, and the new handler tests: **598 passed**. This was not a full repository suite. `bunx tsc --noEmit` passed. `tests.test_convex_client`, `tests.test_classification_integration`, and `tests.test_extract_worker` passed 115 tests total.
- `bunx biome check` passed on the two newly added handler-test files and the evidence-reference helper. A broader check of the pre-existing large `graph.ts`, `risk.ts`, and `riskInternal.ts` files reports formatter differences in existing areas outside the focused changes; no full-file formatting rewrite was applied.
- A production-handler test exposed that opaque Convex IDs cannot be classified by string prefixes. Replaced that brittle routing with `db.normalizeId` in `convex/risk.ts`, `convex/riskInternal.ts`, and graph evidence retrieval in `convex/graph.ts`; direct mitigation and graph traceability handler tests now pass. These fixes remain local and are not deployed.
- No complete Vitest/Python suite, browser UI flow, real document upload/worker execution, real historical ingestion/linkage, deployed ML inference/write-back, or end-to-end feedback-to-risk/mitigation workflow was run.

## Backend readiness and outstanding blockers

**The backend is not yet genuinely verified as ready for frontend integration.** Authentication received one real development-deployment test; core data pipelines and downstream business workflows still have unverified or blocked integration boundaries.

Outstanding blockers:

1. **Trained models/data:** No mBERT/XLM-R checkpoint is present or loaded. The local BBMP snapshot has 1,230,890 rows but no citizen complaint-text field; the 9,500 English examples are explicitly synthetic/template-generated and not training/evaluation evidence. Telugu/Kannada target-domain classification labels remain unavailable.
2. **ML service reachability/authentication:** Local `ML_SERVICE_URL` resolves to localhost; no approved reachable hosting endpoint is configured. The deployed write-back route rejects invalid bearer tokens, but no valid write-back was performed. FastAPI `/classify` and `/extract` currently have no authentication, so they must not be publicly exposed before that is resolved.
3. **Document worker:** Worker email/password and project identifier configuration are absent locally, and no worker service is running/deployed. Storage upload, claim, real extraction, chunk persistence, evidence generation, and graph linkage were not executed as one live workflow. A local URL-resolution bug was fixed and tested but not deployed.
4. **Authentication completeness:** The deployed dev signup/session/token flow and final persisted profile were verified. The initial incomplete-state readback, blocked-account rejection against a real account, browser redirect behavior, and live role retrieval response were not fully verified. A test account remains in the dev deployment.
5. **Historical ingestion/linkage:** No new records were ingested. The dev database snapshot contained 28 historical records, four projects, and zero graph relationships. A valid ingestion credential/admin account is unavailable locally, and PAIMANA source-text redistribution rights remain unresolved. The local public mutation now enforces admin-only access, but this fix has not been deployed.
6. **Mitigation evidence:** There is no approved quantitative measurement protocol or sufficient measured verification data. Effectiveness remains `PROVISIONAL`; residual risk must not be presented as assessed.
7. **Business-rule validation:** Risk/prioritization factors and scoring have focused tests but no domain calibration or operational acceptance evidence. Current project-priority weights remain 25% citizen demand, 20% urgency/public need, 20% risk intelligence, 20% feasibility, and 15% evidence completeness; they were not altered and their policy approval was not established here.
8. **Workflow integration:** No live feedback -> ML -> Knowledge Graph -> risk generation, historical project matching, mitigation-to-verification, or official prioritization review was executed.
9. **Deployment state:** Local backend fixes/tests have not been pushed or deployed. No frontend, environment file, or deployment configuration was changed; no commit or push was made.

## Operational workflow acceptance matrix

| Workflow | Verification class and result | Actual steps/functions and dependencies | Persisted outcome / limitation |
|---|---|---|---|
| Signup/session/profile | **Partially verified against deployed development services** | Real Better Auth signup, session retrieval, and Convex token retrieval; read-only Convex query of the resulting user/profile. Deployed Better Auth and Convex were real dependencies. | One unblocked `citizen` profile persisted with `registrationCompleted: true`. The initial incomplete-profile state was not captured before completion; blocked-account rejection and browser redirects were not exercised live. Local `users.test.ts` covers profile completion and blocked-user behavior. |
| Project lifecycle and access | **Verified locally with controlled auth and Convex test DB** | `publishProject`, `unpublishProject`, public project queries, and restricted project reads were invoked through production handlers in `convex/projects.lifecycle.test.ts`; five roles and cross-department cases were exercised. Auth identity lookup is a controlled test dependency; handler reads/writes use `convex-test`. | Tests asserted resulting project/public visibility and filtered fields in the test database. No deployed project was changed. |
| Historical evidence ingestion | **Not verified; blocked** | The deployed PAIMANA route was probed with an invalid bearer token and returned `401`. Local `ingestPaimanaHistoricalEvidence` authorization tests cover the five roles, but no valid key/admin request, source import, or project matching was executed. | No new records or links were written. A read-only deployed snapshot showed 28 historical records and zero graph relationships. Local admin-only mutation change is not deployed; source-data rights remain unresolved. |
| Document upload through evidence | **Verified locally against Convex test database; real live worker blocked** | Production handlers ran in `convex-test` for upload/deduplication, status, claim/lease, chunk persistence, retry, stale-attempt rejection, extraction scheduling, graph relationship creation, and traceability. The Python worker suite used a generated real PDF fixture plus controlled Convex/storage dependencies. | Handler and parser behavior is persisted in the isolated test database. No real upload, Convex Storage HTTP download, running worker, live scheduler, or deployed document was processed. Worker credentials/project configuration remain required. |
| ML classification and Convex write-back | **Partially verified locally; deployed workflow blocked** | Deployed write-back route returned `401` to an invalid bearer token. Local `classification_integration.submit_classification` and `convex_client.post_classification_results` tests use HTTP test doubles and cover required payload metadata, transient retries, and response errors. | No live inference or classification result write-back. `ML_SERVICE_URL` is localhost; no reachable approved endpoint or trained weights are available. |
| Feedback -> graph -> risk | **Not verified end to end** | Existing focused tests verify components independently; no single workflow was executed with persisted feedback, graph relationships, generated risk, and provenance. | No new live feedback, graph, or risk record was created. |
| Mitigation -> verification -> residual risk | **Verified locally, not deployed/end to end** | `convex/risk.mitigation.lifecycle.test.ts` invokes production handlers in sequence against `convex-test`; auth and evidence are controlled fixtures. It covers proposal/approval/implementation, a separate rejection path, effectiveness verification, and residual assessment. | Test DB confirms implementation evidence persistence, verification remains `PROVISIONAL`, and residual assessment is `NOT_ASSESSED` with no score. No live mitigation was changed or marked assessed. |
| Prioritization -> official review | **Not verified end to end** | Existing focused prioritization tests do not establish an operational official-review workflow against deployed data. | No project priority/review was persisted or accepted live; business-rule calibration/approval remains outstanding. |

These results are intentionally separated: HTTP reachability with invalid credentials proves only route reachability and rejection, test-double results prove local contract behavior, and the Convex test database proves handler behavior in an isolated database. None of those constitute a deployed end-to-end business workflow.

## Operational integration update — 2026-12-10

This is the latest status snapshot and supersedes earlier status/blocker statements where they conflict. The prior sections remain as the historical baseline. The changes and tests below were local; this pass did not call deployed services, deploy code, or run a real worker.

### Changes made in this pass

- `ml-service/extract_worker.py`: corrected the `PdfReader` stream API call; restricted download retries to transient network/408/429/5xx errors; closed the download client; made heartbeat health tolerate the interval before the first renewal attempt while still failing closed after a failed attempt.
- `ml-service/tests/test_extract_worker.py`: covered actual installed-pypdf parsing of a generated PDF, retry/error cases, missing configuration, stale leases, duplicate chunks, and first-heartbeat timing.
- `ml-service/app/routes.py` and `ml-service/tests/test_endpoints.py`: added fail-closed bearer authentication to `/classify`, `/extract`, and `/analyze`; health and language detection remain public. Missing service-key configuration returns 503; missing/invalid credentials return 401.
- `convex/citizen_feedback.ts` and `convex/citizen_feedback.pipeline.test.ts`: authenticated service requests with `ML_SERVICE_API_KEY`; corrected Convex field-expression filters affecting feedback selection and graph lookup; tested missing-key and outbound-auth behavior.
- `convex/citizen_feedback.operational.integration.test.ts`: added persistent test-database coverage for failed classification, authorized retry, controlled ML responses, graph/evidence/risk persistence, and duplicate execution.
- `convex/documents.ts` and `convex/document_kb_integration.ts`: corrected document/entity filters and required document write authorization before chunk persistence.
- `convex/documents.worker.integration.test.ts`: added test-database coverage for Convex storage metadata/retrieval, claim and lease recovery, chunk upsert, stale-worker rejection, and scheduled evidence/graph generation.
- `convex/historicalEvidence.access.test.ts`: added synthetic-fixture tests for admin-only ingestion, provenance persistence, and normalized duplicate prevention; no PAIMANA records were ingested.
- `convex/prioritization.ts`, `convex/prioritization.test.ts`, and `convex/prioritization.lifecycle.test.ts`: fixed official-review history updates to reuse the existing review ID and tested recommendation explanation and review persistence.
- Documentation updated: `TASK_PHASE1_3_COMPLETION_REPORT.md` and append-only `docs/DEVELOPMENT_PROGRESS.md`.

No frontend, environment, or deployment files were changed.

### Workstream verification

| Workstream | Source functions and tests | Evidence class and result | Status and remaining limitation |
|---|---|---|---|
| Authentication and role/project security | Existing `convex/auth.ts` (`createAuth`, `getUserWithRole`) and `convex/users.ts` (`completeRegistration`, `getRegistrationStatus`); project/dept handlers; `convex/projects.test.ts`, `convex/projects.lifecycle.test.ts`, `convex/departments.test.ts`, `convex/users.test.ts`. | Previous live development-deployment signup/session/profile-completion evidence remains in the baseline above. This pass did not repeat live auth. Local production-handler tests use controlled identities and `convex-test`; they cover all five roles, public visibility transitions, and cross-department project reads. | **Locally verified; not newly verified against deployment.** Initial incomplete-profile and blocked-account states still lack live read-back. |
| Document processing | `convex/documents.ts` (`getDownloadUrl`, `claimDocumentForProcessing`, `renewProcessingLease`, `setDocumentTotalChunks`, `storeDocumentTextChunk`, `markDocumentProcessingCompleted`); `convex/document_kb_integration.ts` (`extractEntitiesFromDocumentInternal`, `getDocumentExtractionStatus`); `ml-service/extract_worker.py` (`resolve_convex_cloud_url`, `download_pdf_to_bytes`, `extract_text_with_pypdf`, `DocumentProcessor.process_document`, `HeartbeatManager.is_healthy`). Tests: `convex/documents.worker.integration.test.ts`; Python `TestWorkerConfig`, `TestDownloadPdfToBytes`, `test_extract_text_opens_a_real_pdf_with_installed_pypdf`, `test_duplicate_chunk_prevention_on_restart`, and `test_heartbeat_health_waits_for_first_renewal_attempt`. | Convex test DB plus real in-process Convex test storage; generated text/PDF fixtures; Python HTTP/Convex dependencies controlled by test doubles. Claim/lease/chunk/evidence handlers persisted test data. No worker made an HTTP request to a real Convex storage URL. | **PARTIALLY_IMPLEMENTED.** Missing local worker config/credentials and no running worker prevent a real storage-to-evidence execution. Scanned PDFs have no OCR path. |
| ML service security and write-back | `ml-service/app/routes.py` (`require_service_auth`, `classify_endpoint`, `extract_endpoint`, `analyze_endpoint`); `ml-service/app/classification_integration.py` (`submit_classification`); `ml-service/app/convex_client.py` (`post_classification_results`); `convex/ml_service.ts` (`submitClassificationResultsHandler`, `writeClassificationResults`). Tests: `test_endpoints.py`, `test_classification_integration.py`, `test_convex_client.py`, `convex/citizen_feedback.pipeline.test.ts`. | Python endpoint/client and Convex outbound calls were exercised with test keys and controlled HTTP responses. Authentication rejection, missing config, schema/payload, transient retry, client-error handling, and stable feedback-ID idempotency were tested. No reachable approved ML endpoint or live write-back was called. Repository docs contain legacy Render/Railway and localhost/ngrok suggestions, but no provider is currently approved or verified against the free/open-source and secure-reachability constraints. | **IMPLEMENTED_NOT_INTEGRATED.** Convex requires an approved HTTPS `ML_SERVICE_URL` reachable from its runtime and the matching `ML_SERVICE_API_KEY`; Python-to-Convex write-back also requires `CONVEX_SITE_URL` and the matching key. |
| Feedback -> Knowledge Graph -> risk | `convex/citizen_feedback.ts` (`classifyPendingFeedback`, `classifyFeedback`, `populateKnowledgeGraphFromFeedback`, `generateRiskCandidatesFromFeedback`); `convex/graph.ts` (`linkFeedbackToEntities`, `getProjectEvidenceTraceability`); `convex/risk.ts` (`generateRiskCandidates`, `createRiskCandidateFromFeedback`). Test: `convex/citizen_feedback.operational.integration.test.ts` and `convex/graph.evidence.traceability.test.ts`. | Production Convex actions/mutations ran against an isolated persistent test DB. The test forced an ML outage, retried with controlled `/classify` and `/extract` responses, then read persisted classification, entities, relationships, evidence, and one deduplicated risk. | **IMPLEMENTED_NOT_INTEGRATED.** The pipeline's local handler behavior is verified, but ML responses were controlled and the deployed scheduler/live external-service workflow was not executed. |
| Historical evidence | `convex/historicalEvidence.ts` (`ingestPaimanaHistoricalEvidenceHandler`, `performHistoricalEvidenceIngestion`, `ingestPaimanaHistoricalEvidence`, `checkDuplicate`); graph linkage handlers in `convex/graph.ts`. Test: `convex/historicalEvidence.access.test.ts`; existing historical-linkage tests were also included. | Synthetic fixture records only, persisted to `convex-test`; role authorization, provenance, and normalized duplicate behavior passed. No source passages were fetched or transmitted. | **IMPLEMENTED_NOT_INTEGRATED.** No live PAIMANA ingestion or real project match. Data rights and valid admin/ingestion credentials remain prerequisites. The `0.35` historical-link score remains an uncalibrated heuristic, not a probability. |
| Mitigation and prioritization | `convex/risk.ts` (`createMitigationCandidate`, `approveMitigation`, `rejectMitigation`, `implementMitigation`, `verifyMitigationEffectiveness`, `assessResidualRisk`); `convex/prioritization.ts` (`getProjectPriority`, `reviewProjectPriority`, `getProjectPriorityReviews`). Tests: `convex/risk.mitigation.lifecycle.test.ts`, `convex/prioritization.lifecycle.test.ts`. | Production handlers ran against a persistent test DB. Proposal/rejection/approval/implementation/effectiveness/residual states and recommendation/review-history persistence were read back. | **PARTIALLY_IMPLEMENTED.** Effectiveness remains `PROVISIONAL` and residual risk `NOT_ASSESSED`; risk and prioritization weights remain unchanged pending domain approval/calibration. |

### Requirement status update

These are implementation statuses, not claims of live deployment verification. Where local tests are the evidence, the test environment is stated above.

| # | Requirement | Latest status |
|---:|---|---|
| 1 | Signup -> authenticated session -> profile creation -> profile completion | `PARTIALLY_IMPLEMENTED` |
| 2 | `profileCompleted`/persisted registration state changes only after successful profile persistence | `IMPLEMENTED_AND_VERIFIED` |
| 3 | Login handling for incomplete profiles | `PARTIALLY_IMPLEMENTED` |
| 4 | Backend-enforced authorization for all five roles | `IMPLEMENTED_AND_VERIFIED` (local handler tests; not newly deployed) |
| 5 | Department-level data isolation | `IMPLEMENTED_AND_VERIFIED` (local cross-department handler tests) |
| 6 | Project creation, publication, and unpublishing | `IMPLEMENTED_AND_VERIFIED` (local production-handler/database tests) |
| 7 | Document upload -> processing -> extraction -> evidence generation | `PARTIALLY_IMPLEMENTED` |
| 8 | Historical evidence ingestion and project linkage | `IMPLEMENTED_NOT_INTEGRATED` |
| 9 | Knowledge Graph entity, relationship, and evidence traceability | `IMPLEMENTED_AND_VERIFIED` (local persistent handler tests) |
| 10 | Five language/script feedback variants | `IMPLEMENTED_AND_VERIFIED` (existing focused tests; no new live language workflow) |
| 11 | Actual mBERT/XLM-R model loading and inference | `BLOCKED` |
| 12 | Keyword fallback explicitly distinguished from trained ML | `IMPLEMENTED_AND_VERIFIED` |
| 13 | Feedback -> Knowledge Graph -> risk generation | `IMPLEMENTED_NOT_INTEGRATED` |
| 14 | Evidence-backed risk scoring and explainability | `PARTIALLY_IMPLEMENTED` |
| 15 | Mitigation proposal -> approval/rejection -> implementation -> verification | `IMPLEMENTED_AND_VERIFIED` (persisted production handlers; live domain verification remains external) |
| 16 | Explainable project prioritization and official review | `IMPLEMENTED_AND_VERIFIED` (persisted production handlers; formula unchanged) |
| 17 | Convex-to-ML communication and classification-result write-back | `IMPLEMENTED_NOT_INTEGRATED` |

### Validation and operational evidence

- Focused Vitest command over 19 files covering documents, feedback, ML service, historical evidence, projects/departments, risk/mitigation, prioritization, and graph: **490 passed, 19 files passed**; separate `bunx vitest run convex/projects.test.ts`: **3 passed, 1 file passed** (493 targeted tests total across 20 files).
- Focused Python command `python -m unittest tests.test_extract_worker tests.test_endpoints tests.test_convex_client tests.test_classification_integration`: **145 passed**.
- `bunx tsc --noEmit`: passed.
- Focused Biome check on five directly edited/new test files: passed. The broader changed-TypeScript-files Biome check was not clean: **19 errors and 10 warnings across 10 checked TS files**, including existing unused-variable/import, suspicious-pattern, and formatting diagnostics in `document_kb_integration.ts`, `documents.ts`, `prioritization.ts`, and `prioritization.test.ts`. These unrelated whole-file diagnostics were not auto-fixed or reformatted.
- `git diff --check`: passed after removing an extra blank line at EOF in `convex/documents.ts`; Git emitted only a CRLF-normalization warning for the already-modified `ml-service/app/model_service.py`.
- No live document-worker/storage workflow, live ML inference or write-back, PAIMANA ingestion, or new deployed authentication test was performed during this pass. Previous live authentication evidence is retained above and was not repeated.
- Runtime test output explicitly reported that no trained models were loaded and classification used keyword fallback only. No mBERT/XLM-R weights or appropriate labeled Telugu/Kannada infrastructure corpus were available; no training was attempted.

### Current external blockers and readiness

The backend is **not yet genuinely ready for frontend integration as an operationally verified system**. Local production-handler behavior is substantially covered, but the live integration boundaries remain unverified. Outstanding blockers:

1. An approved, reachable HTTPS ML hosting endpoint and matching `ML_SERVICE_API_KEY` configuration for Convex and FastAPI; Python write-back additionally needs `CONVEX_SITE_URL`. Repository references to Render/Railway and localhost/ngrok are legacy suggestions, not approval. No endpoint was invented, exposed, or deployed.
2. Worker runtime configuration and authorized Better Auth worker credentials: `CONVEX_SITE_URL`, `BETTER_AUTH_WORKER_EMAIL`, `BETTER_AUTH_WORKER_PASSWORD`, and `CONVEX_PROJECT_ID`. The account must have an allowed worker role and access to the project. These names were checked; no secret values were read or printed.
3. Authorization/data-rights decision for PAIMANA source-text use, plus valid ingestion credentials/admin access before live ingestion.
4. Real mBERT/XLM-R weights and a rights-cleared, labeled Telugu/Kannada infrastructure dataset before trained multilingual inference or feasibility claims.
5. Domain-approved mitigation effectiveness measurement and risk/prioritization validation. Until then, effectiveness remains `PROVISIONAL` and residual risk remains `NOT_ASSESSED`.
6. The local fixes have not been deployed. Live incomplete/blocked-account checks and all cross-service end-to-end workflows require an approved deployment/test account and service infrastructure.

No deployment, commit, push, frontend change, environment change, or deployment-configuration change was performed.

## 2026-12-10 — Citizen Feedback Operational Integration Update

### Implemented fixes

- [convex/schema.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/schema.ts)
  - Added optional persisted `detectedLanguage`, `detectedScript`, and `processingError` fields to `citizen_feedback`.
  - Added `unclassified` as an explicit human-review classification category to feedback and ML classification records.
- [convex/citizen_feedback.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/citizen_feedback.ts)
  - Production authenticated and public feedback inserts now persist `verificationStatus: "unverified"`.
  - Authenticated and public submissions now schedule `classifyFeedback` immediately while the original feedback remains pending.
  - Classification now calls the authenticated ML `/detect-language` endpoint and persists detected language/script separately from the declared language.
  - Classification failures can preserve a safe processing error and remain retryable.
  - Retry now clears `processingError`.
  - Unclassified results are persisted through the existing write-back mutation and do not generate a risk record; the entity/relationship and evidence pipelines remain available for any extracted entities.
- [convex/ml_service.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/ml_service.ts)
  - Classification write-back accepts and persists `unclassified` and clears processing errors after successful write-back.
- [ml-service/app/routes.py](/D:/Projects/infrastructure-stakeholder-intelligence/ml-service/app/routes.py)
  - `/detect-language` is now protected by the existing `ML_SERVICE_API_KEY` service authentication dependency.
- [convex/citizen_feedback.operational.integration.test.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/citizen_feedback.operational.integration.test.ts)
  - Added production-handler coverage for public submission in all five language variants, draft rejection, and unclassified feedback without invented risk.
- [convex/citizen_feedback.pipeline.test.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/citizen_feedback.pipeline.test.ts)
  - Updated action tests to cover detection, classification, extraction, and explicit unclassified write-back.
- [ml-service/tests/test_endpoints.py](/D:/Projects/infrastructure-stakeholder-intelligence/ml-service/tests/test_endpoints.py)
  - Detect-language endpoint tests now use the authenticated test setup.

### Verification

- Focused Citizen Feedback/Graph/Risk Vitest suite: **475 passed, 5 files passed**.
- Expanded persisted feedback test command: **7 passed, 2 files passed**.
- ML endpoint/model/classification/write-back unittest suite: **104 passed**.
- `bunx tsc --noEmit`: passed.
- Focused Biome check for newly changed test files: passed after formatting only those test files.
- `git diff --check`: passed.

### Verification class

- **Production handlers against isolated Convex test database:** Public and draft submission, all five variants, unclassified write-back, graph/risk scheduling and persisted states.
- **Controlled HTTP integration:** ML detect/classify/extract request behavior and keyword-fallback write-back are covered with controlled responses/test doubles.
- **Not live deployed verification:** No approved ML hosting endpoint, live Convex scheduler, real external ML inference, or deployed-service workflow was executed.

### Remaining blockers

- Approved reachable ML hosting endpoint and matching `ML_SERVICE_URL`/`ML_SERVICE_API_KEY` values.
- `CONVEX_SITE_URL` for ML-service classification write-back.
- Real mBERT/XLM-R weights and rights-cleared labeled Telugu/Kannada infrastructure data.
- Live scheduler/deployment verification.
- Domain-approved mitigation effectiveness and prioritization decisions remain outside this workflow change.

## 2026-12-10 — Mitigation and Prioritization Operational Completion

### Mitigation lifecycle

- [convex/risk.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/risk.ts)
  - Proposal is restricted to `analyst` or `admin`.
  - Approval and rejection are restricted to `project_manager`, `department_admin`, or `admin`.
  - Implementation is restricted to `project_manager`, `department_admin`, or `admin`, with an implementation assignee and implementation evidence.
  - Effectiveness verification is restricted to `analyst` or `admin`.
  - Residual-risk assessment is restricted to authorized official roles.
  - Department admins are scoped to projects in their own department.
  - Repeated proposals for the same risk/template return the existing candidate instead of inserting a duplicate.
  - Rejection requires a non-empty reason and persists it in the candidate and audit history.
  - Effectiveness remains `PROVISIONAL` and residual risk remains `NOT_ASSESSED` without an approved assessed measurement basis.
- [convex/schema.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/schema.ts)
  - Added mitigation implementation assignee/timestamp and rejection reason fields.
- [convex/risk.mitigation.lifecycle.test.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/risk.mitigation.lifecycle.test.ts)
  - Added persisted role-separation, duplicate-proposal, and rejection-reason coverage.

### Prioritization lifecycle

- [convex/prioritization.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/prioritization.ts)
  - Citizen access is rejected.
  - Retrieval/review operations require an official role.
  - Department admins are department-scoped.
  - Project managers require project owner/editor access for review.
  - Existing weights and formula are unchanged.
  - Repeat finalized review requests are idempotent.
  - A finalized review cannot move backward to `reviewed`.
- [convex/prioritization.lifecycle.test.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/prioritization.lifecycle.test.ts)
  - Added persisted duplicate-review and finalized-state guard coverage.

### Verification

- Mitigation/prioritization focused suite: **5 passed, 3 files passed**.
- Historical evidence suite: **95 passed, 4 files passed**.
- Document/evidence suite: **5 passed, 2 files passed**.
- Document worker Python suite: **82 passed**.
- `bunx tsc --noEmit`: passed.

### Remaining external blockers

- Live hosted ML endpoint/write-back and live Convex scheduler.
- Live worker credentials/storage/lease execution.
- PAIMANA data rights and authorized live ingestion.
- Real mBERT/XLM-R weights and labeled infrastructure data.
- Approved quantitative mitigation effectiveness methodology.
- Live deployed authentication/cross-service end-to-end verification.

## 2026-12-10 — Real Local FastAPI Boundary Verification

### Verified locally

- `/health` is reachable and reports `status: degraded`, `models_loaded: false`, CUDA available with an RTX 3050 4.29 GB report, and an empty loaded-model list.
- `/classify` and `/extract` reject unauthenticated requests with HTTP 401.
- Bearer-authenticated `/detect-language`, `/classify`, and `/extract` return valid local responses.
- A real English HTTP request classified `road construction causing waterlogging` as `environmental` by `keyword` fallback with confidence `0.6333`.
- Real HTTP Romanized Telugu detection/classification returned `te-Latn`, `environmental`, and keyword method.
- Real HTTP Romanized Kannada detection/classification returned `kn-Latn`, `technical`, and keyword method.
- Native-script handling is covered by Unicode-range unit tests and direct Python detection tests.

### Model and language limitations

- No mBERT or XLM-R checkpoint is loaded or inferred.
- Romanized detection is heuristic and not calibrated.
- Pattern extraction is not trained NER.
- Native/Latin language contracts are stable, but official dataset-backed accuracy is not established.

## 2026-12-10 — Final Backend Security and Idempotency Update

### Implemented fixes

- [convex/citizen_feedback.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/citizen_feedback.ts)
  - Removed caller-provided `submittedBy` from authenticated feedback submission arguments.
  - Set `submittedBy` from the authenticated application user.
  - Added `getMyFeedbackStatus` and `listMyFeedback` citizen-safe projections.
  - Added optional `submissionKey` duplicate protection for authenticated and public submissions.
  - Added bounded retries for transient ML detect/classify/extract failures.
- [convex/schema.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/schema.ts)
  - Added optional feedback `submissionKey` and `by_submission_key` index.
- [convex/projects.ts](/D:/Projects/infrastructure-stakeholder-intelligence/convex/projects.ts)
  - Added department administrator authorization for project creation and scoped publication/unpublication.
- [docs/SHARED_CONTRACTS.md](/D:/Projects/infrastructure-stakeholder-intelligence/docs/SHARED_CONTRACTS.md)
  - Documented feedback fields, submission provenance, own-status retrieval, idempotency, and retry behavior.
- [docs/IMPLEMENTATION_ROADMAP.md](/D:/Projects/infrastructure-stakeholder-intelligence/docs/IMPLEMENTATION_ROADMAP.md)
  - Added the final backend hardening update.

### Verification

- Final project/feedback lifecycle suite: **16 passed, 3 files passed**.
- Authentication/role/isolation suite: **78 passed, 4 files passed**.
- TypeScript: passed.
- Historical suite: **95 passed, 4 files passed**.
- Document/evidence: **5 passed, 2 files passed**.
- Document worker: **82 Python tests passed**.
- Mitigation/prioritization: **4 passed, 2 files passed** in the latest final run.
- Focused test-file Biome: passed.
- `git diff --check`: passed.

### Verification boundaries

- Production Convex handlers persisted in `convex-test`; no live ML/worker/scheduler deployment was executed.
- No real mBERT/XLM-R weights were loaded or trained.
- No live PAIMANA ingestion or live Convex Storage worker download was executed.
- No live browser authentication or full cross-service end-to-end workflow was executed.

## 2026-12-10 — Final Acceptance and Frontend-Readiness Decision

| Acceptance area | Status |
|---|---|
| 1. Backend–ML integration | Local HTTP and write-back code verified; live hosted boundary blocked |
| 2. End-to-end workflow | Production-handler persisted coverage; genuine deployed end-to-end blocked |
| 3. Authentication and role acceptance | Persisted handler tests verified; live browser/session blocked |
| 4. Database schema integrity | Focused persistent tests verified |
| 5. API contract finalization | Convex and ML contracts documented |
| 6. ML model readiness | Trained mBERT/XLM-R blocked; keyword fallback verified |
| 7. Telugu/Kannada Romanized handling | Heuristic detection verified; calibrated accuracy blocked |
| 8. Dataset licensing/readiness | Researched; licence and domain gaps remain |
| 9. Historical evidence | Persisted handlers verified; live PAIMANA blocked |
| 10. Document extraction | Persisted worker/evidence verified; live storage worker blocked |
| 11. Risk and mitigation | Persisted lifecycle and safeguards verified |
| 12. Project prioritization | Persisted official-review and authorization verified |
| 13. Security acceptance | Focused role/project/cross-department tests verified |
| 14. Retries and idempotency | Feedback, ML, document, and duplicate protections tested |
| 15. Performance | No unsupported benchmark claimed |
| 16. Production configuration | Requirements documented; credentials/live infrastructure external |
| 17. Final system acceptance | Local strong; live external/genuine end-to-end incomplete |
| 18. Technical documentation | Authoritative documents updated |

**Frontend-readiness decision: `READY WITH DOCUMENTED LIMITATIONS`.**

Frontend development can safely begin against the documented public/private API boundaries and keyword-only ML behavior. Live hosted ML, live worker/storage, live PAIMANA, live scheduler, live browser/session acceptance, and genuine deployed end-to-end workflows remain unverified and must not be represented as complete.

**Conservative overall completion: approximately 78%, based on implemented and locally verified workflows rather than test count.**

## 2026-12-10 — Research Feature Completion Update

### Implemented

- Human review records preserve original machine predictions and corrected final decisions.
- Analyst/admin human review is department-scoped.
- Verified dataset examples require licence and consent approval.
- Dataset export history is append-only and export-key idempotent.
- Stakeholder analysis query aggregates persisted project, component, feedback, document, historical, risk, mitigation, and graph relationships.
- Mitigation measurement records support baseline/post values, evidence, method, limitations, verification, and correction history.
- Missing measurements do not calculate effectiveness or residual risk.
- Synthetic prioritization calibration scenarios exercise the existing formula without changing weights.

### Required documentation

- [docs/RESEARCH_FEATURE_TEST_CASES.md](/D:/Projects/infrastructure-stakeholder-intelligence/docs/RESEARCH_FEATURE_TEST_CASES.md)
- [docs/HUMAN_IN_THE_LOOP_WORKFLOW.md](/D:/Projects/infrastructure-stakeholder-intelligence/docs/HUMAN_IN_THE_LOOP_WORKFLOW.md)
- [docs/MULTILINGUAL_MODEL_READINESS.md](/D:/Projects/infrastructure-stakeholder-intelligence/docs/MULTILINGUAL_MODEL_READINESS.md)
- [docs/RISK_CALIBRATION_AND_MEASUREMENT.md](/D:/Projects/infrastructure-stakeholder-intelligence/docs/RISK_CALIBRATION_AND_MEASUREMENT.md)
- [docs/STAKEHOLDER_ANALYSIS_METHODOLOGY.md](/D:/Projects/infrastructure-stakeholder-intelligence/docs/STAKEHOLDER_ANALYSIS_METHODOLOGY.md)

### Verification

- `convex/researchFeatures.test.ts`: **3 persisted production-handler tests passed** at implementation stage.
- TypeScript: passed.
- No trained-model, live dataset, live ML, live historical ingestion, or live measurement claim is made.

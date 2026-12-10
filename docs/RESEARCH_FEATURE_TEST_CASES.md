# Research Feature Test Cases

All fixtures labelled **SYNTHETIC** are demonstration data only. They are not real citizen feedback or historical records.

## RFT-001 — English road waterlogging

- Feature: Multilingual intelligence
- Category: ML inference test
- Input: `The road construction is causing waterlogging`
- Expected: English detection, Latin script, keyword fallback, no trained-model claim
- Actual: Real local HTTP classified `environmental`, confidence `0.6333`, method `keyword`, `isModelReady=false`
- Result: PASS
- Evidence: Local FastAPI HTTP verification; `ml-service/tests/test_model_service.py`

## RFT-002 — Telugu Romanized road waterlogging

- Input: `Maa prantam lo road construction valla neeru nilichipothondi`
- Expected: `te-Latn`
- Actual: Detected `te-Latn`; classified `environmental`; keyword fallback
- Result: PASS
- Evidence: Local HTTP verification and model endpoint tests

## RFT-003 — Kannada Romanized road waterlogging

- Input: `Namma pradeshadalli raste nirmaanadinda neeru nilluttide`
- Expected: `kn-Latn`
- Actual: Detected `kn-Latn`; classified `technical`; keyword fallback
- Result: PASS
- Evidence: Local HTTP verification and model endpoint tests

## RFT-004 — Native Telugu

- Input: Telugu native-script road waterlogging example
- Expected: `te`, Telugu script
- Actual: Direct Python and Unicode-range unit behavior classify script as Telugu
- Result: PASS
- Evidence: `TestLanguageDetection.test_detects_telugu_native_script`

## RFT-005 — Native Kannada

- Input: Kannada native-script road waterlogging example
- Expected: `kn`, Kannada script
- Actual: Direct Python and Unicode-range unit behavior classify script as Kannada
- Result: PASS
- Evidence: `TestLanguageDetection.test_detects_kannada_native_script`

## RFT-006 — Human review accepts prediction

- Precondition: Synthetic project, synthetic feedback, analyst in project department
- Input: `decision=accepted`, reason provided
- Expected: Audit record, reviewed status, original prediction unchanged
- Actual: Persisted in `human_review_records`; original category remained unchanged
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-007 — Human review corrects classification

- Input: Original `technical`, corrected `environmental`, reason
- Expected: Final category stored separately; original prediction unchanged
- Actual: Review record final category `environmental`, feedback original category `technical`
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-008 — Unauthorized citizen review

- Input: Citizen submits human review
- Expected: `Analyst or admin role required`
- Actual: Denied
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-009 — Cross-department analyst review

- Input: Analyst in another department
- Expected: Cross-department review denied
- Actual: Denied
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-010 — Duplicate human review

- Input: Repeat review of finalized feedback
- Expected: Duplicate result, no second record
- Actual: Duplicate returned
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-011 — Approved dataset example export

- Input: Accepted/corrected record, licence approved, consent approved
- Expected: Verified dataset example and export history
- Actual: One approved example returned, export history prepared
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-012 — Rejected example excluded

- Input: `decision=rejected`
- Expected: No verified dataset example
- Actual: Dataset approval rejects the example
- Result: PASS
- Evidence: Handler implementation

## RFT-013 — Feedback-to-risk workflow

- Precondition: Published project and synthetic feedback
- Expected: Classification, graph, evidence, risk persistence with provenance
- Actual: Persisted Convex test workflow passed
- Result: PASS
- Evidence: `convex/citizen_feedback.operational.integration.test.ts`

## RFT-014 — Unclassified feedback

- Input: Text with no matching keyword
- Expected: `unclassified`, no fabricated risk
- Actual: Persisted unclassified; zero synthetic risk records
- Result: PASS
- Evidence: `convex/citizen_feedback.operational.integration.test.ts`

## RFT-015 — Stakeholder analysis missing entities

- Input: Project with feedback but no stakeholder/component entities
- Expected: Empty lists, no invented relationships
- Actual: Components and stakeholders empty; feedback and provenance preserved
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-016 — Synthetic high need/high risk prioritization

- Input: Active emergency project, social/environmental feedback, critical risk
- Expected: Existing formula result 0-100, higher than low-need/high-risk fixture
- Actual: Formula result in range and higher than low-need fixture
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-017 — Missing mitigation baseline

- Input: Implemented mitigation, baseline only
- Expected: No verified effectiveness, no residual-risk calculation
- Actual: Verification rejected because post-measurement/dates missing
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-018 — Complete mitigation measurement

- Input: Baseline and post values with dates and evidence
- Expected: Pending measurement record can be verified; effectiveness not automatically calculated
- Actual: Record verified while mitigation effectiveness remained `NOT_ASSESSED`
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-019 — Measurement correction

- Input: Corrected post value and reason
- Expected: Audit history, reset to pending
- Actual: Post value corrected, history recorded, status pending
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## RFT-020 — Historical evidence is contextual

- Input: Historical match fixture
- Expected: `HISTORICAL_ANALOG`, never current-project proof
- Actual: Persisted linkage tests preserve historical provenance
- Result: PASS
- Evidence: 95 historical evidence test suite

## RFT-021 — Local ML service unauthenticated

- Input: `/classify` and `/extract` without bearer key
- Expected: HTTP 401
- Actual: HTTP 401
- Result: PASS
- Evidence: Real local FastAPI HTTP verification

## RFT-022 — Local ML service health

- Expected: Degraded, no loaded models
- Actual: `/health` returned `status=degraded`, `models_loaded=false`, CUDA visible
- Result: PASS
- Evidence: Real local FastAPI HTTP verification

## RFT-023 — Trained model claim

- Expected: No claim of mBERT/XLM-R loading
- Actual: Health and classification reports `models_loaded=false`, `method=keyword`
- Result: PASS
- Evidence: Local HTTP and model endpoint tests

## RFT-024 — Incompatible/unsupported domain measurement

- Input: Missing baseline/post, incompatible units or missing evidence
- Expected: No fabricated effectiveness/residual-risk score
- Actual: Missing baseline rejected; no automatic effectiveness calculation
- Result: PASS
- Evidence: `convex/researchFeatures.test.ts`

## Test commands

- `bunx vitest run convex/researchFeatures.test.ts`
- `bunx tsc --noEmit`
- `bunx vitest run convex/citizen_feedback.operational.integration.test.ts convex/citizen_feedback.pipeline.test.ts`
- `python -m unittest tests.test_model_service tests.test_endpoints`
- `bunx vitest run convex/historicalEvidence.access.test.ts convex/historicalEvidence.test.ts convex/historical_linkage.test.ts`

## Known blocked cases

- Live trained-model inference.
- Live hosted Convex–ML workflow.
- Live PAIMANA ingestion.
- Domain-approved risk calibration.
- Domain-approved mitigation metrics and measured effectiveness.

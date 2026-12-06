# Task 7 — Historical Evidence and Risk Mitigation Integration Report

**Date:** 2026-12-06
**Branch:** `feat/devendra/dataset-preparation`
**Status:** ✅ COMPLETE — Integration verified; 1 defect fixed, 1 gap closed

---

## 1. Task Objective

Verify and complete the integration between historical infrastructure evidence, current project details/documents, the Knowledge Graph, citizen feedback, risk candidate generation, risk mitigation recommendations, and residual risk tracking. This was an integration task — existing working modules were not rebuilt.

## 2. Initial Implementation Status

| Component | Status Before Task 7 | Location |
|-----------|---------------------|----------|
| PAIMANA historical evidence ingestion (provenance, dedup, normalization) | ✅ Implemented | `convex/historicalEvidence.ts` (normalizePaimanaRecord, checkDuplicate, authenticated HTTP + mutation ingestion) |
| Historical evidence retrieval (by category/infrastructure type) | ✅ Implemented | `convex/historicalEvidence.ts` getHistoricalEvidence, getHistoricalEvidenceById |
| Historical analogue matching (6-attribute weighted scoring, thresholds) | ✅ Implemented | `convex/risk.ts` findHistoricalAnalogues, computeHistoricalMatchScore |
| Project↔historical-case relationship creation with dedup | ✅ Implemented | `convex/risk.ts` createHistoricalRelationship, getHistoricalAnalogues |
| Document-derived risk generation (5 pilot factors) | ✅ Implemented | `convex/riskInternal.ts` generateRiskCandidatesInternal |
| Citizen feedback → risk (grouped concerns, CITIZEN_VOICE provenance) | ✅ Implemented (Task 6B) | `convex/citizen_feedback.ts` generateRiskCandidatesFromFeedback, `convex/ml_service.ts` scheduler trigger |
| Knowledge Graph entity extraction from documents | ✅ Implemented (Task 5B) | `convex/document_kb_integration.ts` |
| Mitigation lifecycle (proposed→approved→implemented, rejected; effectiveness; residual risk) | ✅ Implemented | `convex/risk.ts` createMitigationCandidate → approveMitigation → implementMitigation → verifyMitigationEffectiveness → assessResidualRisk |
| Unified risk intelligence API | ✅ Implemented | `convex/risk.ts` getProjectRiskIntelligence |

## 3. Gaps and Defects Discovered

| # | Type | Finding | Impact |
|---|------|---------|--------|
| 1 | **Defect** | `rejectMitigation` (`convex/risk.ts:1191`) had **no status guard** — unlike `approveMitigation` (proposed-only) and `implementMitigation` (approved-only). An *implemented* or *already-rejected* mitigation could be rejected. | Implemented mitigations (possibly the sole basis of an ASSESSED residual-risk calculation) could be silently flipped to `rejected`, removing them from `assessResidualRisk` eligibility. Violates the documented state machine (`implemented → []`, `rejected → []`). |
| 2 | **Gap** | `findHistoricalAnalogues` returned an empty `matches` array without distinguishing "no historical evidence ingested" from "evidence exists but nothing matched" or "everything already linked" (Task 7 §3.7: missing historical evidence must be explicitly reported). | Officials could not interpret an empty result; a missing PAIMANA ingestion looked identical to a genuine no-match. |

No other gaps were found. All seven Task 7 §3 historical-evidence requirements, all five §4 risk-analysis requirements, and the complete §5 mitigation lifecycle were verified as already implemented.

## 4. Changes Implemented and Technical Explanation

### 4.1 `rejectMitigation` state machine guard (`convex/risk.ts`)

Added a status guard mirroring the sibling mutations and the documented state machine (`proposed → [approved, rejected]`, `approved → [implemented, rejected]`, `implemented → []`, `rejected → []`):

```typescript
// State machine: only proposed or approved mitigations can be rejected.
// Implemented and already-rejected mitigations are terminal states.
if (mitigation.status !== "proposed" && mitigation.status !== "approved") {
  throw new Error(
    `Cannot reject a mitigation with status '${mitigation.status}'. Only proposed or approved mitigations can be rejected.`,
  );
}
```

**Why this matters for residual risk:** `assessResidualRisk` computes residual risk only from mitigations with `status === "implemented" && effectivenessLevel === "ASSESSED"`. Without the guard, rejecting an implemented mitigation silently removed it from this eligible set while preserving its review history — an unauthorized residual-risk regression with no audit justification. The guard makes implemented/rejected terminal, matching the transition table in `risk.test.ts` and `updateRiskStatus`'s own guarded pattern.

### 4.2 Missing-historical-evidence explicit reporting (`convex/risk.ts` findHistoricalAnalogues)

The query's return contract now includes three new fields:

```typescript
return {
  projectId, projectName, matches,
  totalAvailableHistoricalRecords: totalAvailable,   // all historical_evidence rows
  alreadyLinkedHistoricalRecords: alreadyLinked,     // rows with existing RELATED_TO relationships
  missingHistoricalEvidence?: string,                // undefined when matches exist
};
```

Three mutually exclusive messages:
1. **Nothing ingested** — `totalAvailable === 0`: "No historical evidence has been ingested. Run PAIMANA ingestion before requesting analogues."
2. **All linked** — `matches.length === 0 && alreadyLinked === totalAvailable`: every available record is already related to the project.
3. **No match above threshold** — `matches.length === 0` otherwise: N records exist but none scored ≥ the weak threshold (0.2).

No fabrication: the messages report only counts that were actually observed.

### 4.3 No other code changes

Per Task 7 §7 ("implement only genuine missing integration functionality"), no other modules were modified. Schema unchanged. All existing safeguards verified intact (§6–§9 below).

## 5. Complete Historical Evidence → Risk → Mitigation Workflow (Verified)

```
PAIMANA ingestion (HTTP endpoint, Bearer key; or owner mutation)
    ↓ checkDuplicate (report month + serial + project name) → skip duplicates
    ↓ normalizePaimanaRecord → historical_evidence row (title/source/content,
      relatedCategories, infrastructureTypes, date, fetchedAt; NO projectId — global)
    ↓
findHistoricalAnalogues(projectId)
    ↓ computeHistoricalMatchScore: state (0.15) + infrastructureTypes (0.25) +
      relatedCategories (0.20) + date ≤5yr (0.10) + costMagnitude (0.15) + duration (0.15)
    ↓ threshold: strong ≥0.7 / moderate ≥0.4 / weak ≥0.2; below 0.2 → score 0 (excluded)
    ↓ NEW: explicit missingHistoricalEvidence reporting when matches empty
    ↓
createHistoricalRelationship (owner/editor only)
    ↓ RELATED_TO graph_relationship: project → historical_case
    ↓ evidenceType: "unverified_hypothesis"; rationale JSON in sourcePassage;
      duplicate relationship rejected
    ↓
Risk candidates created independently from:
    - documents (riskInternal PILOT_FACTORS; scheduler after processing completes)
    - citizen feedback (generateRiskCandidatesFromFeedback; scheduler after classification)
    - official identification (identifyRisk / createRiskCandidateFromFeedback)
    ↓
Official reviews via getProjectRiskIntelligence (risks + concerns + evidence by type +
historicalAnalogs with match rationale + mitigation summary)
    ↓ updateRiskStatus: PENDING_REVIEW → ACCEPTED/REJECTED/UNRESOLVED (guarded transitions)
    ↓
suggestMitigations → createMitigationCandidate (status: proposed,
effectivenessLevel: NOT_ASSESSED, missingCoverage computed from actual project coverage)
    ↓ approveMitigation (proposed → approved)  |  rejectMitigation (proposed/approved → rejected; NEW: guard)
    ↓ implementMitigation (approved → implemented; requires same-project document/feedback evidence;
      historical_evidence schema-excluded from implementationEvidenceRef)
    ↓ verifyMitigationEffectiveness (implemented only; percentage 0–100; evidence validated;
      ALWAYS effectivenessLevel = PROVISIONAL — no defensible quantitative method exists)
    ↓ assessResidualRisk:
      - 0 eligible mitigations → NOT_ASSESSED (residual ≠ 0)
      - inherent INSUFFICIENT_DATA → NOT_ASSESSED (null preserved, not 0)
      - 1 eligible + percent → ASSESSED: inherent × (1 − effectiveness/100)
      - ≥2 eligible → PROVISIONAL (no defensible combination formula)
      - appended to residual_risk_assessments (append-only) + risk.auditTrail
```

## 6. How Knowledge Graph Integration Works (Verified)

- **Entities:** `graph_entities` (7 types) created by officials or auto-extracted from document chunks (`document_kb_integration.ts`, pattern-based, `inferred_relationship` evidenceType, confidence 0.5–0.55 placeholders, source passages preserved per chunk).
- **Relationships:** `graph_relationships` (7 types) always carry `evidenceRef` + `evidenceType` + optional `confidence`; `createRelationship` validates existence, project ownership of entities, and evidence project membership.
- **Historical linkage:** project → historical_case via `RELATED_TO` (`createHistoricalRelationship`), evidenceType fixed to `unverified_hypothesis`.
- **Risk linkage:** risks reference `entityId`/`stakeholderId`/`locationId`, validated by `validateGraphEntities` (existence + same-project + type check). `getRiskImpactTrace` exposes the entity path and evidence with sources.
- **Retrieval in QA:** `citizen_qa.ts` retrieves KG entities/relationships with `PATTERN_INFERRED` provenance, always unverified.

## 7. Evidence Provenance and Traceability (Verified)

| Provenance | Source | sourceEvidenceType | Verification derivation |
|-----------|--------|-------------------|------------------------|
| DOCUMENTED | documents | verified_fact | Explicit `evidence_verifications` record only; processing completion ≠ verification |
| CITIZEN_VOICE | citizen_feedback | reported_concern | Explicit `evidence_verifications` record only; human review ≠ verification |
| PATTERN_INFERRED | graph extraction | inferred_relationship | Always unverified (0.5–0.55 placeholder confidence) |
| HISTORICAL_ANALOG | historical_evidence | unverified_hypothesis | **Always unverified — cannot establish verified current-project facts** |

Enforcement points (all verified in code):
- `identifyRisk` / `validateAndGetEvidenceRecord`: historical evidence rejects `verified_fact`/`reported_concern` evidenceTypes.
- `addEvidence`: derives strength/verification from the source (caller cannot falsify); rejects evidenceType/source mismatch; rejects historical+verified.
- `implementMitigation`/`verifyMitigationEffectiveness`: schema union excludes `historical_evidence` from implementation/effectiveness evidence refs.
- Risks from historical/citizen sources start `PENDING_REVIEW` + `INSUFFICIENT_DATA` — never auto-ACCEPTED, never auto-scored.
- Traceability: PAIMANA source string carries report month, PDF page, section, serial; document evidence carries doc IDs/chunks/passages; feedback evidence carries feedback IDs + 500-char source passages.

## 8. Risk Scoring Methodology and Limitations

**Existing defensible method (verified, not invented):** `inherentRiskScore = likelihood × impact × exposure`, each factor 1–5 with labeled scales (heuristic prioritization, not measured probability). Level thresholds: low ≤20, medium 21–60, high 61–80, critical ≥81.

**Evidence-based honesty rules (verified):**
- Any missing factor → `inherentRiskScore: null`, `riskLevel: INSUFFICIENT_DATA` — never a fabricated score.
- Factors are assigned by officials; citizen feedback and historical analogues create risks *without* factors (INSUFFICIENT_DATA, PENDING_REVIEW).
- Severity is never derived from feedback frequency. Frequency × confidence × category weight produces a *citizen-concern priority score* (grouping/prioritization only) — it never feeds likelihood/impact/exposure.
- Residual risk: single ASSESSED mitigation → `inherent × (1 − eff/100)`; multiple → PROVISIONAL (no combination formula); ASSESSED effectiveness is currently unachievable (always PROVISIONAL pending a quantitative method).
- Officials retain final authority: only `updateRiskStatus` (owner/editor) transitions risk status; the system never self-ACCEPTs.

**Limitations (documented, not fixed):** no quantitative effectiveness methodology (ASSESSED unreachable); confidence values uncalibrated; scales are prioritization heuristics.

## 9. Mitigation Lifecycle and Residual Risk Handling (Verified + 1 Fix)

States: `proposed | approved | rejected | implemented` (distinguished in schema). Transitions now fully guarded:

| From | Allowed To | Guard location |
|------|-----------|----------------|
| proposed | approved, rejected | approveMitigation / rejectMitigation |
| approved | implemented, rejected | implementMitigation / rejectMitigation |
| implemented | *(terminal)* | **NEW guard in rejectMitigation** |
| rejected | *(terminal)* | **NEW guard in rejectMitigation** |

- **Audit history:** every transition appends to `risk_mitigations.reviewHistory` (action, performedBy, performedAt, notes); risk auditTrail records identified/status_updated/residual_risk_assessed; `residual_risk_assessments` is append-only with mitigation effectiveness snapshots.
- **Responsible officials + timestamps:** stored on every audit entry and review-history entry.
- **Unauthorized changes prevented:** RBAC (`checkUserProjectRole`) — viewer cannot mutate; owner/editor can; transitions guarded by state machine; cross-project evidence rejected.
- **Effectiveness:** never marked effective without evidence; even with evidence it stays PROVISIONAL (human-estimated) until a quantitative method exists.
- **Residual risk ≠ 0 by default:** NOT_ASSESSED without eligible mitigations; null inherent score preserved for INSUFFICIENT_DATA.

## 10. Database/Schema Changes

**None.** The existing schema fully supports the integration. All 20 tables verified in use as designed (risks, risk_mitigations, residual_risk_assessments, evidence_items, evidence_verifications, historical_evidence, graph_entities, graph_relationships, citizen_feedback, documents, etc.).

## 11. Exact Files Changed

| File | Change |
|------|--------|
| `convex/risk.ts` | Added state guard in `rejectMitigation` (+6 lines); added `totalAvailableHistoricalRecords`, `alreadyLinkedHistoricalRecords`, `missingHistoricalEvidence` to `findHistoricalAnalogues` return (+19 lines) |
| `convex/risk.test.ts` | Added "Task 7 — Historical Evidence and Risk Mitigation Integration" describe block: 23 tests (+250 lines) |

No other application files were modified.

## 12. Tests, Commands and Actual Results

**23 new tests** in `convex/risk.test.ts` covering all 16 Task 7 §8 test areas:

| Test area | Tests | Verifies |
|-----------|-------|----------|
| 9/14. Mitigation rejection / unauthorized changes | 5 | rejectMitigation guard: proposed ✓, approved ✓, implemented ✗, rejected ✗; residual-risk eligibility preserved |
| 1/7. Historical retrieval / missing evidence | 5 | missingHistoricalEvidence contract: none ingested / no match / all linked / matches exist / response shape |
| 2/3/4. Historical association, provenance, not-verified-fact | 3 | PAIMANA source preservation, global vs project-scoped, addEvidence always-unverified derivation |
| 15. Audit history preservation | 4 | reviewHistory append-only, rejected retains history, residual ≠ 0, residual = 40 (not 0) |
| 6. Evidence categories distinguishable | 2 | 4-way provenance derivation; citizen/historical ≠ documented_fact |
| 16. Insufficient evidence / risk scoring behavior | 4 | factor-source sufficiency, INSUFFICIENT_DATA, frequency ≠ severity, official authority |

```bash
bun test --run convex/risk.test.ts   # → 367 pass, 0 fail (was 344)
bun test --run convex/               # → 820 pass, 0 fail (was 797)
bunx tsc --noEmit                    # → exit 0
bun run build                        # → exit 0 (Next.js 16.4.6, compiled successfully)
```

Python tests unaffected (no ML-service files changed; 163 tests previously verified pass).

## 13. Authorization and Security

- All mutations authenticate via `checkUserAuthorized` (not authenticated / blocked / unregistered rejected).
- RBAC via `checkUserProjectRole`: owner/editor can mutate risks and mitigations; viewer read-only; none rejected. `createHistoricalRelationship` requires owner/editor explicitly.
- Project isolation: document/feedback evidence must share the risk's projectId; graph entities validated same-project; historical evidence is intentionally global (by design — past projects are not project data).
- PAIMANA ingestion HTTP endpoint: Bearer-key authentication with timing-safe comparison; 503 when unconfigured; payload validation (≤1000 records, per-field checks).
- No secrets, feedback content, or API keys logged.

## 14. Remaining Limitations

1. **ASSESSED effectiveness unreachable** — `verifyMitigationEffectiveness` always returns PROVISIONAL; no defensible quantitative validation method exists. Consequently `assessResidualRisk` can never reach ASSESSED either. This is a deliberate safety property, pending a validated methodology.
2. **No DB integration tests** — all tests are helper-level unit tests (mock contexts / logic mirrors); Convex production-function integration tests require a Convex test environment that is not installed.
3. **INT-01B live verification blocked** — ML service not deployed; live classification→risk pipeline untested against a real deployment.
4. **Historical match on cost/duration parses free text** — `computeHistoricalMatchScore` regexes cost/duration out of normalized content; PAIMANA ingestion could later store structured cost/duration fields for more reliable matching (not done — out of scope).

## 15. Deployment Status

| Environment | Status | Evidence |
|-------------|--------|----------|
| TypeScript compilation | ✅ | `tsc --noEmit` exit 0 |
| Unit tests (Convex) | ✅ | 820 pass, 0 fail |
| Unit tests (Python) | ✅ | 163 pass, 0 fail (unaffected; verified earlier same day) |
| Production build | ✅ | `bun run build` exit 0 |
| DB integration tests | ⚠️ | Not installed/not possible without Convex test environment |
| Live verification | ⛔ | INT-01B blocked (ML deployment pending) |

## 16. Implemented / Unit-Tested / Integration-Tested / Live-Verified / Blocked

| Capability | Implemented | Unit-tested | Integration-tested | Live-verified | Blocked |
|-----------|:-----------:|:-----------:|:------------------:|:-------------:|:-------:|
| PAIMANA ingestion + dedup + provenance | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | — |
| Historical retrieval + filtering | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | — |
| Analogue matching + relationship creation | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | — |
| **Missing-evidence explicit reporting (new)** | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | — |
| Historical safeguards (never verified current facts) | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | — |
| Document → KG → risk candidate generation | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | — |
| Citizen feedback → risk (Task 6B trigger chain) | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | INT-01B |
| **rejectMitigation state guard (new)** | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | — |
| Mitigation lifecycle + audit history | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | — |
| Residual risk (NOT_ASSESSED/PROVISIONAL; ASSESSED unreachable) | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | — |
| RBAC + project isolation | ✅ | ✅ | ⚠️ logic-mirror only | ⛔ | — |

**Overall:** All seven integration surfaces (historical evidence, documents, KG, citizen feedback, risk candidates, mitigations, residual risk) are implemented and connected. Task 7 fixed the one genuine state-machine defect and closed the missing-evidence reporting gap; everything else was verified intact. 820 Convex tests pass, TypeScript compiles, production build succeeds.

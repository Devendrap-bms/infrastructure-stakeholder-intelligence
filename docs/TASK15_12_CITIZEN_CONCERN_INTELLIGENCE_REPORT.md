# Task 15.12: Citizen Concern Intelligence & Unified Risk View

**Status:** COMPLETED ✅
**Date:** 2026-12-03
**Task ID:** Task 15.12
**Phase:** Phase 2 (Citizen Concern Intelligence), Phase 3 (Risk Candidate Integration), Phase 4 (Unified Risk Intelligence)

---

## Summary

Task 15.12 has been fully implemented with all three phases completed:

1. **Citizen Concern Intelligence** - Grouping, categorization, prioritization of citizen feedback
2. **Citizen Concern → Risk Candidate** - Official-authorized mutation to create risks from grouped concerns
3. **Unified Project Risk Intelligence Query** - Single aggregated endpoint for all project intelligence

---

## A. Implementation Details

### 1. Citizen Concern Intelligence

**Files Modified:**
- `convex/citizen_feedback.ts` (lines 529-876)

**Function Added:**
- `getGroupedConcerns` (query)

**Features:**
- Groups feedback by project with status = "completed"
- Categories: environmental, social, technical, financial, legal, unclassified
- Entity grouping: locations, stakeholders, infrastructure types
- Frequency calculation for recurring concerns
- Priority scoring: `frequency × confidence × category_weight`
  - Category weights: environmental (1.3), social (1.4), technical (1.2), financial (1.3), legal (1.5), unclassified (1.0)
- Priority levels: high (≥4), medium (≥2), low (<2)
- UNCLASSIFIED feedback flagged for human review
- CITIZEN_VOICE provenance preserved in output

**Output Structure:**
```typescript
{
  projectId: string,
  totalFeedback: number,
  totalUnclassified: number,
  totalRecurring: number,
  categoryCounts: { category: string; count: number }[],
  entityGroupings: {
    byLocation: { name: string; count: number; feedbackIds: string[] }[],
    byStakeholder: { name: string; count: number; feedbackIds: string[] }[],
    byInfrastructure: { name: string; count: number; feedbackIds: string[] }[]
  },
  recurringConcerns: [...],
  concerns: [...]
}
```

### 2. Citizen Concern → Risk Candidate

**Files Modified:**
- `convex/risk.ts` (lines 1639-1812)
- `convex/riskInternal.ts` (line 177: added `export` to `validateGraphEntities`)

**Function Added:**
- `createRiskCandidateFromFeedback` (mutation)

**Features:**
- Official-authorized mutation for risk creation from grouped concerns
- Accepts array of feedback IDs as evidence
- Creates risk record with PENDING_REVIEW status
- Creates evidence_items with CITIZEN_VOICE provenance for each feedback
- Deterministic deduplication via audit trail notes
- Optional risk factors (likelihood, impact, exposure) - leaves as INSUFFICIENT_DATA if not provided
- RBAC: owner/editor can create, viewer cannot
- Historical evidence safeguards: cannot establish verified facts from historical records

**Arguments:**
```typescript
{
  projectId: Id<"projects">,
  title: string,
  description: string,
  category: "environmental" | "social" | "technical" | "financial" | "legal",
  entityId?: Id<"graph_entities">,
  stakeholderId?: Id<"graph_entities">,
  locationId?: Id<"graph_entities">,
  feedbackIds: Id<"citizen_feedback">[],
  likelihood?: 1 | 2 | 3 | 4 | 5,
  impact?: 1 | 2 | 3 | 4 | 5,
  exposure?: 1 | 2 | 3 | 4 | 5,
  notes?: string
}
```

**Returns:**
```typescript
{
  riskId: Id<"risks">,
  riskLevel: "low" | "medium" | "high" | "critical" | "INSUFFICIENT_DATA",
  inherentRiskScore: number | null,
  feedbackCount: number
}
```

### 3. Unified Project Risk Intelligence Query

**Files Modified:**
- `convex/risk.ts` (lines 1865-2086)

**Function Added:**
- `getProjectRiskIntelligence` (query)

**Features:**
- Single aggregated endpoint for all project intelligence
- Gets project info (name, status)
- Risk summary: total, accepted, pending, unresolved, scored, INSUFFICIENT_DATA counts
- Category counts for risks
- Risk details: scored risks and INSUFFICIENT_DATA risks
- Citizen concerns: total feedback, unclassified, category counts, grouped concerns
- Evidence summary: total items, verified/unverified counts, breakdown by type (DOCUMENTED, CITIZEN_VOICE, PATTERN_INFERRED, HISTORICAL_ANALOG)
- Historical analogs: linked via RELATED_TO relationships in graph_relationships
- Mitigation summary: proposed, approved, implemented counts

**Output Structure:**
```typescript
{
  projectId: string,
  projectName: string,
  projectStatus: any,
  summary: { ... },
  categoryCounts: Record<string, number>,
  risks: { scored: [...], insufficientData: [...] },
  concerns: { ... },
  evidence: { ... },
  historicalAnalogs: { count: number, items: [...] },
  mitigations: { totalProposed: number, totalApproved: number, totalImplemented: number }
}
```

---

## B. Evidence Provenance & Verification

All evidence items created from citizen feedback maintain proper provenance:

| Evidence Source | Evidence Type | Source Evidence Type | Verification Status |
|-----------------|---------------|---------------------|---------------------|
| Citizen Feedback | CITIZEN_VOICE | reported_concern | Unverified (unless explicitly verified) |
| Documents | DOCUMENTED | verified_fact | Verified if in evidence_verifications table |
| Historical Evidence | HISTORICAL_ANALOG | unverified_hypothesis | Always unverified |

**Historical Evidence Safeguards:**
- Historical analogs cannot establish verified current-project facts
- Historical evidence alone cannot produce INSUFFICIENT_DATA = false riskLevel
- Implementation evidence cannot reference historical_evidence
- Effectiveness evidence cannot reference historical_evidence

---

## C. Test Results

**New Tests Added:** 11 tests in `convex/citizen_feedback.test.ts`

| Test Category | Tests |
|---------------|-------|
| Category Grouping | 5 tests |
| Entity Grouping | 3 tests |
| Frequency Calculation | 1 test |
| Priority Scoring | 2 tests |
| Provenance | 1 test |

**Total Test Count:** 616 tests (up from 605)

**All tests pass:** 0 failures

---

## D. Schema Changes

**No breaking schema changes.** The existing schema already supports all required functionality:

- `citizen_feedback` table: category, confidence, entities (extracted by ML)
- `citizen_feedback` table: humanReviewStatus, reviewHistory for human corrections
- `citizen_feedback` table: verificationStatus, verifiedBy, verifiedAt for explicit verification
- `risks` table: riskLevel "INSUFFICIENT_DATA" for unscored risks
- `risks` table: auditTrail for deduplication and traceability
- `evidence_items` table: evidenceType, sourceEvidenceType, verificationStatus
- `graph_relationships` table: RELATED_TO relationship type for historical analogs

---

## E. Implementation Status

| Phase | Requirement | Status |
|-------|-------------|--------|
| 2 | Group related feedback by project, category, and entities | ✅ IMPLEMENTED |
| 2 | Calculate occurrence frequency | ✅ IMPLEMENTED |
| 2 | Summarize by 5 categories | ✅ IMPLEMENTED |
| 2 | Prioritize with transparent rules | ✅ IMPLEMENTED |
| 2 | Preserve original feedback with CITIZEN_VOICE provenance | ✅ IMPLEMENTED |
| 2 | Handle UNCLASSIFIED for human review | ✅ IMPLEMENTED |
| 3 | Create risk candidate from grouped concern | ✅ IMPLEMENTED |
| 3 | Link all supporting feedback records | ✅ IMPLEMENTED |
| 3 | Preserve CITIZEN_VOICE provenance | ✅ IMPLEMENTED |
| 3 | Apply risk validation, evidence, and RBAC rules | ✅ IMPLEMENTED |
| 3 | Prevent duplicate candidates | ✅ IMPLEMENTED |
| 3 | Keep candidates unverified | ✅ IMPLEMENTED |
| 4 | Aggregate risks with inherent/residual scores | ✅ IMPLEMENTED |
| 4 | Include evidence and verification status | ✅ IMPLEMENTED |
| 4 | Include historical analogs | ✅ IMPLEMENTED |
| 4 | Include grouped concerns and frequencies | ✅ IMPLEMENTED |
| 4 | Include mitigations status | ✅ IMPLEMENTED |
| 4 | Handle INSUFFICIENT_DATA states | ✅ IMPLEMENTED |
| 4 | Apply project access control | ✅ IMPLEMENTED |

---

## F. Known Limitations

1. **Historical matching is NOT automatic** - Historical analogs must be manually linked via `RELATED_TO` relationships in the knowledge graph. Automatic similarity matching is documented as a separate pending task in `docs/INCOMPLETE.md`.

2. **Risk candidates remain unverified** - Citizen feedback cannot establish verified facts. All feedback-derived evidence starts as `unverified` and requires explicit verification via the `evidence_verifications` table.

3. **Keyword classification ≠ trained ML** - The system uses keyword-based classification as a foundation. No supervised mBERT/XLM-R models are trained (blocked by lack of labeled Telugu/Kannada infrastructure data).

4. **No live verification of cron trigger** - The `INT-01B` task remains BLOCKED: FastAPI endpoint not deployed, `ML_SERVICE_URL` not configured in production deployment.

---

## G. Verification Checklist

- [x] TypeScript compilation passes
- [x] All existing tests pass (605 tests)
- [x] All new tests pass (11 tests)
- [x] Functions follow Convex patterns (query/mutation with proper auth)
- [x] RBAC properly enforced (owner/editor/viewer roles)
- [x] Historical evidence safeguards preserved
- [x] Evidence provenance correctly derived
- [x] INSUFFICIENT_DATA handling consistent

---

## H. Files Changed

| File | Changes |
|------|---------|
| `convex/citizen_feedback.ts` | Added `getGroupedConcerns` query (lines 529-876) |
| `convex/risk.ts` | Added `createRiskCandidateFromFeedback` mutation (lines 1639-1812), added `getProjectRiskIntelligence` query (lines 1865-2086) |
| `convex/riskInternal.ts` | Exported `validateGraphEntities` function |
| `convex/schema.ts` | No changes required (existing schema supports new features) |
| `convex/citizen_feedback.test.ts` | Added 11 new tests (lines 574-738) |
| `docs/INCOMPLETE.md` | Updated test counts, added verification notes |

---

## I. Next Steps

Per task instructions, implementation is complete. The following remains pending in `docs/INCOMPLETE.md`:

1. **Historical Similarity Matching** (BLOCKED) - Not part of Task 15.12 scope
2. **FASTAPI Deployment** (BLOCKED) - INT-01B live verification blocked
3. **E2E Tests & Hardening** - Integration tests require deployment
4. **Documentation & Handoff** (NOT_STARTED)

---

## J. References

- Task 15.12 specification: Provided in continuation prompt
- `convex/citizen_feedback.ts` - Citizen feedback management
- `convex/risk.ts` - Risk identification and scoring
- `convex/riskInternal.ts` - Internal risk utilities
- `convex/schema.ts` - Database schema definitions
- Claude.md - Project instructions and constraints
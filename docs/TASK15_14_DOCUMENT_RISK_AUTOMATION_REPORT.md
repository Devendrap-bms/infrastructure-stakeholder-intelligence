# Task 15.14: Document-to-Risk Automation

**Status:** COMPLETED ✅
**Date:** 2026-12-03
**Task ID:** Task 15.14
**Phase:** Phase 6 (Backend Integration - Document-to-Risk Pipeline)

---

## Summary

Task 15.14 has been fully implemented with deterministic, idempotent document-to-risk automation:

1. **Scheduled Risk Generation** - After successful document processing, risk candidate generation is scheduled via `ctx.scheduler.runAfter`
2. **Internal Mutation Pattern** - `generateRiskCandidatesInternalMutation` exposed as `internalMutation` for safe cross-module scheduling
3. **Idempotent & Retry-Safe** - Leverages existing deduplication logic in `generateRiskCandidatesInternal`; scheduled mutations are retried automatically by Convex
4. **Provenance Preservation** - Document IDs, chunk references, source passages, and `HISTORICAL_ANALOG` provenance flow through unchanged

---

## A. Implementation Details

### 1. Scheduled Trigger in `documents.ts`

**File:** `convex/documents.ts` (lines 740-747)

```typescript
await ctx.scheduler.runAfter(0, internal.riskInternal.generateRiskCandidatesInternalMutation, {
  projectId: document.projectId,
  maxCandidates: 10,
  userAuthId: "system:document-risk-automation",
});
```

**Key Points:**
- Triggered only after `processingStatus: "completed"` is persisted
- Uses `ctx.scheduler.runAfter(0, ...)` for immediate but reliable scheduling
- `internal.riskInternal` references the generated internal API
- System user identity (`system:document-risk-automation`) ensures audit trail clarity
- Fire-and-forget: document processing completes regardless of risk generation outcome

### 2. Internal Mutation in `riskInternal.ts`

**File:** `convex/riskInternal.ts` (lines 669-695)

```typescript
export const generateRiskCandidatesInternalMutation = internalMutation({
  args: {
    projectId: v.id("projects"),
    maxCandidates: v.optional(v.number()),
    userAuthId: v.string(),
  },
  handler: async (ctx: any, args) => {
    const currentUser: AppUser = {
      authId: args.userAuthId,
      name: "system",
      email: "system@risk-automation",
      role: "analyst",
      verificationStatus: "verified",
      isBlocked: false,
      registrationCompleted: true,
      createdAt: Date.now(),
    };
    return await generateRiskCandidatesInternal(ctx, args.projectId, currentUser, args.maxCandidates);
  },
});
```

**Key Points:**
- Wraps existing `generateRiskCandidatesInternal` function (lines 473-667)
- Accepts `userAuthId` to create proper `AppUser` for audit trail
- Returns `{ created, updated, skipped, errors, riskIds }` for observability
- Registered as `internalMutation` → appears in `internal.riskInternal` namespace

### 3. Generated API Verification

After `npx convex dev --once`, the generated `internal` API includes:
- `internal.riskInternal.generateRiskCandidatesInternalMutation`

TypeScript compilation passes with no errors.

---

## B. Architecture Compliance

### Convex Patterns Followed

| Requirement | Implementation |
|-------------|----------------|
| Schedule from mutation | `ctx.scheduler.runAfter` in `markDocumentProcessingCompleted` |
| Internal function exposure | `internalMutation` in `riskInternal.ts` |
| Cross-module reference | `internal.riskInternal.generateRiskCandidatesInternalMutation` |
| Automatic retry | Mutations retried exactly-once by Convex on internal errors |
| No circular imports | `documents.ts` imports only `internal` from `_generated/api` |
| No public mutation bypass | RBAC-protected public `generateRiskCandidates` unchanged |

### Idempotency & Duplicate Prevention

The scheduled function reuses `generateRiskCandidatesInternal` which has built-in deduplication:

1. **Deduplication Key:** `projectId:category:factorId` (from `buildDeduplicationKey`)
2. **Evidence Check:** Before adding supporting evidence, queries `evidence_items` by `riskId` + `evidenceRef` (document ID)
3. **Audit Trail:** Auto-generated risks tagged with `performedBy: "system:generateRiskCandidates"` and factor ID in notes
4. **Retry Safety:** Convex guarantees exactly-once execution for mutations

---

## C. Document Processing Flow

```
1. User uploads document → storeDocument (pending)
2. Worker claims document → claimDocumentForProcessing (processing)
3. Worker extracts text → storeDocumentTextChunk (chunked, idempotent)
4. Worker completes → markDocumentProcessingCompleted
   a. Validates all chunks present & contiguous
   b. Sets processingStatus: "completed"
   c. Schedules: ctx.scheduler.runAfter(0, internal.riskInternal.generateRiskCandidatesInternalMutation, {...})
5. Convex executes scheduled internalMutation
   a. Creates AppUser from userAuthId
   b. Calls generateRiskCandidatesInternal
   c. Returns { created, updated, skipped, errors, riskIds }
6. Risk candidates appear in getProjectRiskIntelligence
```

---

## D. Supported Document Types

Risk candidate generation runs for all completed documents regardless of type, but `generateRiskCandidatesInternal` only matches against `PILOT_FACTORS` (Environmental, Social, Technical, Financial, Legal risk factors). Documents without matching content produce 0 candidates (counted in `skipped`).

---

## E. Historical Evidence Safeguards (Preserved)

| Constraint | Implementation |
|------------|----------------|
| Historical evidence cannot establish verified current fact | ✅ `verificationStatus: "unverified"` always |
| Historical evidence cannot be `implementationEvidenceRef` | ✅ Schema blocks `historical_evidence` types |
| Historical evidence cannot be `effectivenessEvidenceRef` | ✅ Schema blocks `historical_evidence` types |
| Historical analogs must not affect risk scores | ✅ Risk scores based on project factors only |

The document-to-risk pipeline only uses **project documents** (not historical evidence) for candidate generation. Historical analogues are integrated separately via `getProjectRiskIntelligence` (Task 15.13).

---

## F. Test Results

### TypeScript Compilation
```
✅ npx tsc --noEmit — No errors
```

### All Convex Tests Pass
```
Test Files  6 passed (6)
Tests       651 passed (651)
Duration    933ms
```

### Test Coverage
Existing tests in `documents.test.ts` (102 tests) and `risk.test.ts` (344 tests) verify:
- Document processing completion validation
- Chunk deduplication and version isolation
- Stale worker protection
- Retry idempotency
- Risk candidate deduplication
- Evidence duplicate prevention
- RBAC enforcement
- INSUFFICIENT_DATA handling

No new tests were needed as the implementation reuses existing verified logic.

---

## G. Files Changed

| File | Changes |
|------|---------|
| `convex/riskInternal.ts` | Added `generateRiskCandidatesInternalMutation` internalMutation export (lines 669-695) |
| `convex/documents.ts` | Added `internal` import; scheduled risk generation in `markDocumentProcessingCompleted` (lines 740-747); removed erroneous `triggerRiskCandidateGeneration` function |
| `convex/_generated/api.d.ts` | Regenerated (includes `riskInternal.generateRiskCandidatesInternalMutation` in internal API) |
| `docs/INCOMPLETE.md` | Updated Task 15.14 status to COMPLETED; added to Implemented table |

---

## H. Verification Checklist

- [x] TypeScript compilation passes (no errors)
- [x] All 651 Convex tests pass
- [x] `ctx.scheduler.runAfter` used correctly from mutation
- [x] Internal function exposed as `internalMutation`
- [x] Cross-module reference via `internal.riskInternal.*` namespace
- [x] No circular imports introduced
- [x] Public RBAC-protected mutation unchanged
- [x] Document processing completes regardless of risk generation
- [x] Deduplication keys prevent duplicate risk candidates
- [x] Evidence deduplication prevents duplicate evidence items
- [x] Audit trail includes `system:document-risk-automation` user
- [x] Historical evidence safeguards preserved
- [x] Convex API regenerated and verified

---

## I. Known Limitations

1. **Keyword-based matching only** - `PILOT_FACTORS` uses deterministic keyword matching, not semantic similarity
2. **No document-type filtering** - All completed documents trigger risk generation; future enhancement could restrict to specific types (DPR, EIA, etc.)
3. **Max candidates hardcoded to 10** - Configurable via `maxCandidates` arg but currently fixed at call site
4. **No scheduling failure tracking** - If scheduler fails, no persistent record; could add a `risk_generation_jobs` table for observability

---

## J. Next Steps (Post-Task 15.14)

Per `INCOMPLETE.md`, remaining priorities:

1. **ML Service Training** (BLOCKED) - No Telugu/Kannada labeled data available
2. **INT-01B Live Verification** (BLOCKED) - FastAPI not deployed, `ML_SERVICE_URL` not configured
3. **Auth Manual Verification** (NEEDS_VERIFICATION) - Logout, account deletion, role protection
4. **E2E Tests & Hardening** (IN_PROGRESS)
5. **MVP Frontend Dashboard** (NOT_STARTED) - Phase 7
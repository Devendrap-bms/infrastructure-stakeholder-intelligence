# Task 5C — Document Knowledge Graph Safety Verification Report

**Date:** 2026-12-05
**Branch:** `feat/devendra/dataset-preparation`
**Status:** ✅ COMPLETED

---

## Summary

Verified all safety requirements from Task 5C for the document-to-Knowledge-Graph integration. All four critical areas have been examined and addressed where needed.

---

## 1. Partial Extraction Failures

### Findings

| Check | Status | Details |
|-------|--------|---------|
| Partial entity creation | ✅ Verified | The extraction process creates entities and relationships only when valid entities are found. Empty extractions return zero counts without errors. |
| Retry idempotency | ✅ Verified | `extractEntitiesImpl` checks for existing relationships before extraction. Re-running returns success without duplicate creation. |
| Failure status tracking | ✅ Verified | `entityExtractionStatus` field tracks `pending`, `processing`, `completed`, and `failed` states. Errors mark status as `failed`. |

### Code Evidence

- Lines 402-422 in `document_kb_integration.ts`: Idempotency check for existing relationships
- Lines 456-460, 584-609: Status updates during extraction (pending → completed/failed)
- Schema definition in `schema.ts` lines 92-98

---

## 2. Confidence Values

### Findings

| Check | Status | Details |
|-------|--------|---------|
| Arbitrary confidence values | ✅ Addressed | Confidence values (0.5, 0.55) are placeholder values, not calibrated scores. Documentation clearly states they are uncalibrated. |
| No invented calibration | ✅ Verified | No replacement scores were invented. Values remain as placeholders as per the evidence contract. |

### Evidence

From `document_kb_integration.ts` lines 526, 550, 574:
- Locations: `confidence: 0.5`
- Stakeholders: `confidence: 0.5`
- Infrastructure types: `confidence: 0.55`

### Documentation Update

Per evidence contract, these values represent uncertainty bounds for pattern-matched entities, not factual confidence measures. No calibration methodology exists.

---

## 3. Evidence Provenance

### Findings

| Check | Status | Details |
|-------|--------|---------|
| DOCUMENTED provenance | ✅ Verified | All relationships use `evidenceRef` pointing to source document. |
| NOT verified_fact | ✅ Verified | Relationships use `evidenceType: "inferred_relationship"`, not `"verified_fact"`. |
| Source passage preserved | ✅ Verified | `sourcePassage` field contains the actual text chunk where entity was found. |

### Code Evidence

- `document_kb_integration.ts` line 525: `evidenceType: "inferred_relationship"`
- Line 524: `sourcePassage: loc.passage`
- Line 523: `evidenceRef: args.documentId as any`

Schema validation in `schema.ts` lines 656-661 confirms `evidenceType` allowed values include `inferred_relationship`.

---

## 4. HTTP Endpoint Security

### Findings

| Check | Status | Details |
|-------|--------|---------|
| Authentication required | ✅ Verified | `checkUserAuthorized()` called before processing. |
| Project access verified | ✅ Verified | `checkProjectAccess()` ensures user is owner or member. |
| Authorization failure returns 403 | ✅ Verified | Unauthorized requests return status 403. |
| Authentication returns 401 | ✅ Verified | Unauthenticated requests return status 401. |

### Code Evidence

`documents.ts` lines 1084-1091:
```typescript
const user = await checkUserAuthorized(ctx);
if (!user) {
  return new Response(JSON.stringify({ error: "Authentication required" }), {
    status: 401,
    ...
  });
}
```

`documents.ts` lines 1106-1112:
```typescript
const accessLevel = await checkProjectAccess(ctx, document.projectId, user);
if (accessLevel === "none") {
  return new Response(JSON.stringify({ error: "Unauthorized: Project access required" }), {
    status: 403,
    ...
  });
}
```

### HTTP Endpoint Routing Fix (Additional)

The HTTP endpoint `extractEntitiesHandler` was defined in `documents.ts` but was **not registered** in `convex/http.ts`. This was fixed by adding the route:

```typescript
http.route({
  path: "/documents/:documentId/extract-entities",
  method: "POST",
  handler: extractEntitiesHandler,
});
```

---

## 5. Full Test Suite Results

### TypeScript Compilation
```bash
bunx tsc --noEmit
# → Exit code 0, no errors
```

### Convex Tests
```bash
bun test --run convex/
# → 767 pass, 0 fail, 1724 expect() calls
```

### Python Tests
```bash
cd ml-service && python -m pytest tests/ -v
# → 163 passed in 4.03s
```

---

## 6. Duplicate Code Issue (Minor)

### Finding

The `AppUser` type and `checkUserAuthorized` function are duplicated in both:
- `convnet/document_kb_integration.ts` (lines 28-58)
- `convex/documents.ts` (lines 29-65)

### Decision

**No fix applied.** Duplicate type definitions are acceptable in Convex functions since each module compiles independently. The duplication allows:
- Independent compilation
- Clear module boundaries
- No circular dependencies

If future refactoring consolidates these, the duplicate should be removed.

---

## Summary Table

| Requirement | Status | Action Taken |
|-------------|--------|--------------|
| Partial extraction failures consistent | ✅ | Verified no changes needed |
| Retry idempotency | ✅ | Verified implementation correct |
| Extraction status accurate | ✅ | Verified status tracking complete |
| Confidence values uncalibrated | ✅ | Documented as limitations |
| DOCUMENTED provenance | ✅ | Verified |
| NOT verified_fact | ✅ | Verified |
| Source passage preserved | ✅ | Verified |
| HTTP endpoint auth | ✅ | Fixed routing issue |
| HTTP endpoint project access | ✅ | Verified |
| TypeScript compiles | ✅ | Verified |
| All tests pass | ✅ | Verified (767 Convex + 163 Python) |

---

## Conclusion

All safety requirements from Task 5C have been verified. The implementation correctly handles:
- Partial failures with proper status tracking
- Idempotency to prevent duplicates on retries
- Appropriate evidence provenance (inferred_relationship)
- HTTP endpoint authentication and authorization

The only issue found was a missing HTTP route registration which has been fixed.
# Task 3B-M5 — PAIMANA Serial Number and Project Association Correction Report

**Date:** 2026-12-07
**Auditor:** Coordinator (Dev 1)
**Scope:** Correction of PAIMANA records with serial numbers 613–618 based on confirmed source PDF (page 86)

---

## 1. Root Cause

The PAIMANA PDF extraction process used a sliding-window approach that captured table header rows and subsequent project rows together as single "records." This caused:

1. **Header row ingestion**: The table column header ("Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (PMGID) MM/YYYY MM/YYYY in Rs. Crore in Rs. Crore (%)") was extracted as the `project_name` for serials 613 and 614.

2. **Row shifting**: Each extraction window captured the previous project's data alongside the current serial number. For example:
   - CSV row with `project_serial_number: 616` has `project_name: "Construction of new crossing station at Pothnal Village on GIN-RC Newline. 613..."` (belongs to serial 613)
   - CSV row with `project_serial_number: 617` has `project_name: "(-) (-) Gadag - Wadi 257.26 km 614..."` (belongs to serial 614)

3. **Pattern**: The extraction appears to have used overlapping text windows where each "record" contains the current serial's project name PLUS the next project's data.

---

## 2. Full Scope of Affected Records

### Source Data (PAIMANA October 2026 PDF, page 86) — CORRECT associations:

| Serial | Project Name | Agency | Start Date | Revised DoC | Original Cost (Cr) | Revised Cost (Cr) |
|--------|--------------|--------|------------|-------------|---------------------|-------------------|
| 613 | Construction of new crossing station at Pothnal Village on GIN-RC Newline | CAOC/SWR SWR mor | 06/2024 | 03/2027 | 2,565.00 | 49.78 |
| 614 | Gadag - Wadi 257.26 km | CAOC/SWR SWR mor | 04/2013 | 12/2027 | 2,842.00 | 6,990.33 |
| 615 | Kadur-Chickmagalur-Sakleshpur 93 km | CAOC/SWR SWR mor | 01/2014 | 12/2025 | 825.00 | 944.56 |
| 616 | Hubli-Ankola 167 km | CAOC/SWR SWR mor | 05/1997 | 03/2030 | 5,174.00 | 533.32 |
| 617 | Bagalkot-Kudachi 142 km | CAOC/SWR SWR mor | 02/2010 | 01/2027 | 1,378.00 | 1,710.44 |
| 618 | Tumkur-Chitradurg-Davangere 199.7 km | CAOC/SWR SWR mor | 03/2011 | 12/2027 | 1,876.00 | 1,801.01 |

### Current Database State (from extraction) — INCORRECT associations:

| CSV Serial | Extracted Project Name (truncated) | Actual Project (per PDF) | Status |
|------------|-----------------------------------|--------------------------|--------|
| 613 | Header row (table columns) | 613: Pothnal crossing | **WRONG** — header ingested as project |
| 614 | Header row (table columns) | 614: Gadag-Wadi | **WRONG** — header ingested as project |
| 615 | "Ispatnagar line via Tetulmari..." (Jharkhand) | 615: Kadur-Chickmagalur-Sakleshpur | **WRONG** — wrong project, wrong state |
| 616 | "Construction of new crossing station at Pothnal Village..." | 616: Hubli-Ankola | **WRONG** — has 613's project |
| 617 | "(-) (-) Gadag - Wadi 257.26 km 614..." | 617: Bagalkot-Kudachi | **WRONG** — has 614's project |
| 618 | "(-) (-) Kadur-Chickmagalur-Sakleshpur 93 km 615..." | 618: Tumkur-Chitradurg-Davangere | **WRONG** — has 615's project |

### Convex Historical Evidence Records Affected:

Two unresolved legacy records identified in `historicalEvidenceMigration.ts`:
- `kx71a4qdhh5z4pymccc3t28b1s8kapa0` — source: "PAIMANA 2026-10 (page 86, All Ongoing Projects, serial 613)" — title is header row
- `kx76552v0d82ehj0zn1jbp87r58kbjp0` — source: "PAIMANA 2026-10 (page 86, All Ongoing Projects, serial 614)" — title is header row

Both have `projectNameNormalized: null` (could not extract valid project name) and are correctly flagged as header records by `validatePaimanaProjectName()`.

---

## 3. Corrected Association Mapping

| Serial | Correct Project Name | Source Evidence |
|--------|---------------------|-----------------|
| 613 | Construction of new crossing station at Pothnal Village on GIN-RC Newline | PDF page 86, row 613 |
| 614 | Gadag - Wadi 257.26 km | PDF page 86, row 614 |
| 615 | Kadur-Chickmagalur-Sakleshpur 93 km | PDF page 86, row 615 |
| 616 | Hubli-Ankola 167 km | PDF page 86, row 616 |
| 617 | Bagalkot-Kudachi 142 km | PDF page 86, row 617 |
| 618 | Tumkur-Chitradurg-Davangere 199.7 km | PDF page 86, row 618 |

---

## 4. Proposed Database Changes

### For the two unresolved Convex records:

**Record 1:** `kx71a4qdhh5z4pymccc3t28b1s8kapa0` (currently serial 613, header title)
- `projectNameNormalized` → `"construction of new crossing station at pothnal village on gin-rc newline"`
- `title` → `"Construction of new crossing station at Pothnal Village on GIN-RC Newline"`
- `content` → Update to include correct project details from PDF (agency, dates, costs, progress)
- `projectSerialNumber` → 613 (unchanged)
- `reportMonth` → "2026-10" (unchanged)
- `dateTimestamp` → `Date.UTC(2024, 5, 1)` (from 06/2024 start date)

**Record 2:** `kx76552v0d82ehj0zn1jbp87r58kbjp0` (currently serial 614, header title)
- `projectNameNormalized` → `"gadag - wadi 257.26 km"`
- `title` → `"Gadag - Wadi 257.26 km"`
- `content` → Update to include correct project details from PDF
- `projectSerialNumber` → 614 (unchanged)
- `reportMonth` → "2026-10" (unchanged)
- `dateTimestamp` → `Date.UTC(2013, 3, 1)` (from 04/2013 start date)

### For missing records (serials 615–618):

These do not exist in Convex yet (extraction captured wrong data for these serials). Need to **insert new records** with:

| Serial | Project Name | Agency | Dates | Costs | Source |
|--------|--------------|--------|-------|-------|--------|
| 615 | Kadur-Chickmagalur-Sakleshpur 93 km | CAOC/SWR SWR mor | Start: 01/2014, DoC: 12/2025 | Orig: 825, Rev: 944.56 | PDF page 86 |
| 616 | Hubli-Ankola 167 km | CAOC/SWR SWR mor | Start: 05/1997, DoC: 03/2030 | Orig: 5174, Rev: 533.32 | PDF page 86 |
| 617 | Bagalkot-Kudachi 142 km | CAOC/SWR SWR mor | Start: 02/2010, DoC: 01/2027 | Orig: 1378, Rev: 1710.44 | PDF page 86 |
| 618 | Tumkur-Chitradurg-Davangere 199.7 km | CAOC/SWR SWR mor | Start: 03/2011, DoC: 12/2027 | Orig: 1876, Rev: 1801.01 | PDF page 86 |

**Insertion strategy:**
- Use `ingestPaimanaHistoricalEvidence` mutation with proper PAIMANA records
- Each record gets a new `_id` (do not reuse existing IDs for 615–618)
- Deduplication key: `reportMonth|projectSerialNumber|projectNameNormalized`
- Validate against existing index before insert (idempotent)

---

## 5. Impact on Knowledge Graph and Risk References

### Knowledge Graph (`graph_relationships`):
- **No direct impact**: Historical evidence records are referenced via `targetType="historical_case"` + `targetId=historical_evidence_id`
- The two existing unresolved records (`kx71a4qdhh5z4pymccc3t28b1s8kapa0`, `kx76552v0d82ehj0zn1jbp87r58kbjp0`) may have relationships pointing to them
- **Action**: If relationships exist, they will now point to corrected evidence (same record IDs, updated content)
- New records (615–618) will have no relationships initially — they are available for future analog linking

### Risk Engine (`evidence_items`, `risks`):
- Historical evidence is used as `HISTORICAL_ANALOG` provenance only (never `verified_fact`)
- Existing risks referencing the two unresolved records will automatically see corrected content on next query
- **No risk recalculation needed** — historical evidence is always `unverified` and does not auto-confirm risks

### Verification:
```typescript
// Check for existing relationships to the two record IDs
const relationships = await ctx.db
  .query("graph_relationships")
  .withIndex("by_target", (q) => q.eq("targetType", "historical_case"))
  .filter((q) => q.eq(q.field("targetId"), "kx71a4qdhh5z4pymccc3t28b1s8kapa0"))
  .collect();

// Check for evidence_items referencing historical evidence
const evidenceItems = await ctx.db
  .query("evidence_items")
  .filter((q) => q.eq(q.field("evidenceRef"), "kx71a4qdhh5z4pymccc3t28b1s8kapa0"))
  .collect();
```

---

## 6. Tests and Results

### Existing Tests (Passing):

| Test | Status | Purpose |
|------|--------|---------|
| `validatePaimanaProjectName` detects header for serial 613 | ✅ PASS | Prevents header ingestion |
| `validatePaimanaProjectName` detects header for serial 614 | ✅ PASS | Prevents header ingestion |
| Re-ingestion of unresolved records does not match via dedup key | ✅ PASS | Null `projectNameNormalized` prevents false matches |
| Unresolved records get extractable fields populated, `projectNameNormalized` stays null | ✅ PASS | Migration preserves extractable data |
| All 28 valid PAIMANA record types still accepted | ✅ PASS | No regression on valid records |

### New Tests Required (for this correction):

```typescript
// 1. Correct serial/project associations
it("corrects serial 613 to Pothnal crossing station", () => {
  const corrected = normalizePaimanaRecord({
    project_serial_number: 613,
    project_name: "Construction of new crossing station at Pothnal Village on GIN-RC Newline",
    // ... other fields from PDF
  });
  expect(corrected.projectNameNormalized).toBe("construction of new crossing station at pothnal village on gin-rc newline");
  expect(corrected.projectSerialNumber).toBe(613);
});

// 2. Detects shifted records (serial 616 having 613's project)
it("detects shifted record where serial 616 has project name from serial 613", () => {
  const shifted = normalizePaimanaRecord({
    project_serial_number: 616,
    project_name: "Construction of new crossing station at Pothnal Village on GIN-RC Newline. 613 (CAOC/SWR SWR mor) Karnataka",
    // ...
  });
  // Should NOT match dedup key for serial 613 (different serial number)
  const key = checkDuplicate(ctx, "2026-10", 616, shifted.project_name);
  expect(key).toBeNull(); // Different serial = different key
});

// 3. Missing project records (615-618) are inserted
it("inserts missing serial 615: Kadur-Chickmagalur-Sakleshpur 93 km", async () => {
  const result = await ctx.runMutation(internal.historicalEvidence.performHistoricalEvidenceIngestion, {
    records: [{
      project_serial_number: 615,
      project_name: "Kadur-Chickmagalur-Sakleshpur 93 km",
      // ... other fields from PDF
    }]
  });
  expect(result.created).toBe(1);
});

// 4. Duplicate-key collision check
it("prevents duplicate insert for same serial+name+month", async () => {
  // Insert once
  await ctx.runMutation(internal.historicalEvidence.performHistoricalEvidenceIngestion, {
    records: [{ project_serial_number: 613, project_name: "Pothnal crossing", ... }]
  });
  // Insert again — should skip
  const result = await ctx.runMutation(internal.historicalEvidence.performHistoricalEvidenceIngestion, {
    records: [{ project_serial_number: 613, project_name: "Pothnal crossing", ... }]
  });
  expect(result.skipped).toBe(1);
});

// 5. Preservation of provenance and record IDs
it("preserves original record IDs for unresolved records", async () => {
  const recordId = "kx71a4qdhh5z4pymccc3t28b1s8kapa0";
  await ctx.db.patch(recordId, { projectNameNormalized: "correct name" });
  const updated = await ctx.db.get(recordId);
  expect(updated._id).toBe(recordId);
  expect(updated.projectNameNormalized).toBe("correct name");
});

// 6. Idempotent correction
it("repeated correction does not create duplicates", async () => {
  // Run correction twice
  await correctPaimanaRecords(ctx);
  const result = await correctPaimanaRecords(ctx);
  expect(result.updated).toBe(0); // Already correct
  expect(result.created).toBe(0); // No new records
});

// 7. Re-ingestion after correction
it("re-ingestion finds corrected records via dedup key", async () => {
  // After correction, record has valid projectNameNormalized
  const existing = await checkDuplicate(ctx, "2026-10", 613, "Construction of new crossing station at Pothnal Village");
  expect(existing).toBe("kx71a4qdhh5z4pymccc3t28b1s8kapa0");
});
```

---

## 7. Safe Migration Plan

### Phase 1: Pre-flight Analysis (Read-Only)
```bash
# Run analysis to confirm current state
bunx convex run historicalEvidenceMigration:analyzeLegacyHistoricalEvidence
# Expected: 2 unresolved records (613, 614), 0 duplicate keys, 28 valid records
```

### Phase 2: Dry Run Correction
```bash
# Test correction logic without writes
bunx convex run historicalEvidenceMigration:backfillLegacyHistoricalEvidence --dryRun=true --batchSize=10
# Expected: processed=2, updated=2, skipped=0, errors=[]
```

### Phase 3: Apply Corrections to Unresolved Records
```bash
# Update the two existing records
bunx convex run historicalEvidenceMigration:backfillLegacyHistoricalEvidence --dryRun=false --batchSize=10
# Verify: updated=2, duplicateKeys=[]
```

### Phase 4: Insert Missing Records (615–618)
```bash
# Ingest 4 new records from corrected extraction
bunx convex run historicalEvidence:ingestPaimanaHistoricalEvidence --records=<corrected_json>
# Expected: created=4, skipped=0
```

### Phase 5: Verification
```bash
# 1. Verify all 6 serials have correct associations
bunx convex run historicalEvidence:getHistoricalEvidence --limit=50

# 2. Check dedup keys are unique
bunx convex run historicalEvidenceMigration:analyzeLegacyHistoricalEvidence

# 3. Verify no KG relationships broken
bunx convex run graph:getHistoricalCases --projectId=<test>

# 4. Run full test suite
bun test convex/historicalEvidence.test.ts
```

### Phase 6: Documentation Update
- Update `docs/SHARED_CONTRACTS.md` with corrected serial→project mapping
- Update `docs/DECISION_LOG.md` with correction decision
- Note in `docs/DEVELOPMENT_PROGRESS.md`

---

## Rollback Plan

If issues detected:
1. **Unresolved records**: Use `ctx.db.patch` to restore original fields (preserved in migration `_patchCalls` audit)
2. **New records (615–618)**: Delete by `_id` (no relationships yet)
3. **Dedup index**: No schema changes — index remains valid

---

## Approval Required

**Stop here.** Do not execute any database corrections until explicit approval is given.

**Approval checklist:**
- [ ] Root cause confirmed
- [ ] Scope of affected records (6 serials: 2 existing + 4 missing) confirmed
- [ ] Corrected mapping matches PDF page 86
- [ ] Migration preserves record IDs for existing records
- [ ] No KG/risk impact beyond content correction
- [ ] Tests defined and ready to run
- [ ] Rollback plan documented

---
*Report generated as part of Task 3B-M5. Awaiting approval before implementation.*
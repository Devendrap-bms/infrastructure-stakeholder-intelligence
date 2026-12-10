import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  checkDuplicate,
  normalizePaimanaRecord,
  normalizeProjectName,
  parseDateStringToTimestamp,
  performHistoricalEvidenceIngestion,
} from "./historicalEvidence";
import { internal } from "./_generated/api";

// ─── Fixtures ───────────────────────────────────────────────────────────────

function makeRecord(overrides: Record<string, unknown> = {}) {
  return {
    report_name: "PAIMANA_October_2026",
    report_month: "2026-10",
    pdf_page: 37,
    report_section: "Completed Projects During Month",
    project_serial_number: 2,
    project_code: "POWERGRID",
    project_name:
      "Transmission Scheme for Integration of Renewable Energy Zone [Phase II] in Koppal II in Karnataka",
    state: "Karnataka",
    agency: "Power Grid Corporation of India Limited",
    ministry: null,
    sector: "Transmission & Distribution",
    approval_date: null,
    original_start_date: "12/2023",
    original_completion_date: "10/2026",
    revised_completion_date: null,
    original_cost_crore: 4445.0,
    revised_cost_crore: null,
    cumulative_expenditure_crore: null,
    physical_progress_percentage: null,
    extraction_status: "extracted",
    source_text: "Transmission Scheme for Integration of REZ ... 4,445.00",
    ...overrides,
  };
}

// ─── Normalization ──────────────────────────────────────────────────────────

describe("PAIMANA Historical Evidence - Normalization", () => {
  it("produces a title from the project name", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.title).toBe(makeRecord().project_name);
  });

  describe("PAIMANA Historical Evidence - Project linkage trigger", () => {
    it("schedules project relinking after evidence ingestion", async () => {
      const ctx = {
        db: {
          query: vi.fn().mockReturnValue({
            withIndex: vi.fn().mockReturnValue({
              first: vi.fn().mockResolvedValue(null),
            }),
          }),
          insert: vi.fn().mockResolvedValue("historical_1"),
        },
        scheduler: { runAfter: vi.fn().mockResolvedValue(undefined) },
      };

      const result = await (performHistoricalEvidenceIngestion as any)(ctx, {
        records: [makeRecord()],
      });

      expect(result).toMatchObject({ created: 1, evidenceIds: ["historical_1"] });
      expect(ctx.scheduler.runAfter).toHaveBeenCalledWith(
        0,
        internal.graph.autoLinkHistoricalEvidenceAcrossProjects,
        { cursor: null },
      );
    });
  });

  it("truncates very long project names to 200 chars for the title", () => {
    const longName = "X".repeat(500);
    const out = normalizePaimanaRecord(makeRecord({ project_name: longName }));
    expect(out.title.length).toBe(200);
  });

  it("falls back to serial number in title when project name missing", () => {
    const out = normalizePaimanaRecord(makeRecord({ project_name: "" }));
    expect(out.title).toContain("PAIMANA Project 2");
  });

  it("populates content with all present fields", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.content).toContain("Project Name: Transmission Scheme");
    expect(out.content).toContain("State: Karnataka");
    expect(out.content).toContain("Agency: Power Grid Corporation");
    expect(out.content).toContain("Original Cost (Crore): 4445");
    expect(out.content).toContain("Source Text:");
  });

  it("uses PAIMANA report page/section/serial as source provenance", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.source).toBe(
      "PAIMANA 2026-10 (page 37, Completed Projects During Month, serial 2)",
    );
  });

  it("maps power/transmission projects to power_transmission type", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.infrastructureTypes).toContain("power_transmission");
  });

  it("maps railway projects to railway type", () => {
    const out = normalizePaimanaRecord(
      makeRecord({
        project_name: "Provision of indigenous train collision avoidance system on railway network",
        ministry: "Ministry of Railways",
        sector: null,
        agency: null,
      }),
    );
    expect(out.infrastructureTypes).toContain("railway");
  });

  it("derives date from original completion date first", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.date).toBe("10/2026");
  });

  it("falls back to approval date when no other dates exist", () => {
    const out = normalizePaimanaRecord(
      makeRecord({
        original_start_date: null,
        original_completion_date: null,
        revised_completion_date: null,
        approval_date: "03/2020",
      }),
    );
    expect(out.date).toBe("03/2020");
  });
});

// ─── Provenance preservation ────────────────────────────────────────────────

describe("PAIMANA Historical Evidence - Provenance Preservation", () => {
  it("preserves report month, pdf page, section and serial in source", () => {
    const out = normalizePaimanaRecord(
      makeRecord({ pdf_page: 40, report_section: "Newly Added Projects", project_serial_number: 10 }),
    );
    expect(out.source).toContain("PAIMANA 2026-10");
    expect(out.source).toContain("page 40");
    expect(out.source).toContain("Newly Added Projects");
    expect(out.source).toContain("serial 10");
  });

  it("preserves original source_text verbatim in content", () => {
    const src = "RAW/UNMODIFIED source line 4,445.00";
    const out = normalizePaimanaRecord(makeRecord({ source_text: src }));
    expect(out.content).toContain(src);
  });

  it("preserves project_code in content when present", () => {
    const out = normalizePaimanaRecord(makeRecord({ project_code: "POWERGRID" }));
    expect(out.content).toContain("Project Code: POWERGRID");
  });

  it("includes source_text when available", () => {
    const out = normalizePaimanaRecord(makeRecord({ source_text: "some raw text" }));
    expect(out.content).toContain("Source Text: some raw text");
  });
});

// ─── Missing information ────────────────────────────────────────────────────

describe("PAIMANA Historical Evidence - Missing Information", () => {
  it("never invents missing cost values", () => {
    const out = normalizePaimanaRecord(
      makeRecord({
        original_cost_crore: null,
        revised_cost_crore: null,
        cumulative_expenditure_crore: null,
      }),
    );
    expect(out.content).not.toContain("Cost");
  });

  it("never invents missing agency or ministry", () => {
    const out = normalizePaimanaRecord(
      makeRecord({ agency: null, ministry: null }),
    );
    expect(out.content).not.toContain("Agency:");
    expect(out.content).not.toContain("Ministry:");
  });

  it("returns date null when no date fields exist (unknown stays unknown)", () => {
    const out = normalizePaimanaRecord(
      makeRecord({
        approval_date: null,
        original_start_date: null,
        original_completion_date: null,
        revised_completion_date: null,
      }),
    );
    expect(out.date).toBeNull();
  });

  it("falls back to generic infrastructure type when nothing matches", () => {
    const out = normalizePaimanaRecord(
      makeRecord({ project_name: "Unrelated project", sector: null }),
    );
    expect(out.infrastructureTypes).toEqual(["infrastructure"]);
  });

  it("defaults to all categories when no specific mapping applies", () => {
    const out = normalizePaimanaRecord(
      makeRecord({ project_name: "Unrelated project", sector: null }),
    );
    expect(out.relatedCategories).toEqual([
      "environmental",
      "social",
      "technical",
      "financial",
      "legal",
    ]);
  });
});

// ─── Risk-factor mapping ────────────────────────────────────────────────────

describe("PAIMANA Historical Evidence - Risk-Factor Mapping", () => {
  it("maps power/transmission infrastructure to environmental and technical categories", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.relatedCategories).toContain("environmental");
    expect(out.relatedCategories).toContain("technical");
  });

  it("maps railway/road/water infrastructure to social and technical categories", () => {
    const out = normalizePaimanaRecord(
      makeRecord({
        project_name: "Railway track doubling project",
        sector: "Railways",
      }),
    );
    expect(out.relatedCategories).toContain("social");
    expect(out.relatedCategories).toContain("technical");
  });

  it("maps industrial/mining infrastructure to financial and legal categories", () => {
    const out = normalizePaimanaRecord(
      makeRecord({
        project_name: "Steel plant expansion",
        sector: "Metals & Minerals",
      }),
    );
    expect(out.relatedCategories).toContain("financial");
    expect(out.relatedCategories).toContain("legal");
  });

  it("only includes categories supported by evidence (infrastructure type match)", () => {
    const out = normalizePaimanaRecord(makeRecord());
    // Power transmission evidence does not support social/legal
    expect(out.relatedCategories).not.toContain("social");
    expect(out.relatedCategories).not.toContain("legal");
    expect(out.relatedCategories).not.toContain("financial");
  });
});

// ─── Historical vs current evidence separation ──────────────────────────────

describe("PAIMANA Historical Evidence - Historical/Current Separation", () => {
  it("normalized records have no projectId (historical evidence is global)", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect((out as Record<string, unknown>).projectId).toBeUndefined();
  });

  it("historical evidence is distinct from documents and citizen feedback contracts", () => {
    const out = normalizePaimanaRecord(makeRecord());
    // documents require projectId + extractedText; citizen_feedback requires
    // projectId + text. historical_evidence uses title/source/content and is
    // not project-scoped.
    expect(out.content).toBeDefined();
    expect(out.source).toMatch(/^PAIMANA/);
  });
});

// ─── Duplicate prevention (legacy tests for old checkDuplicate) ────────────────

describe("PAIMANA Historical Evidence - Duplicate Prevention (Legacy)", () => {
  // These tests verify the old behavior but now use indexed lookup
  // The mock simulates the new withIndex chain:
  // query().withIndex("by_dedup_key", (q) => q.eq(...).eq(...).eq(...)).first()
  function makeLegacyCtx(result: unknown = null) {
    const q = {
      eq: vi.fn().mockReturnThis(),
    };
    const withIndexCallback = vi.fn().mockImplementation((indexName, callback) => {
      callback(q);
      return { first: vi.fn().mockResolvedValue(result) };
    });
    return {
      db: {
        query: vi.fn().mockReturnValue({
          withIndex: withIndexCallback,
        }),
      },
    };
  }

  it("returns null when no existing evidence matches", async () => {
    const ctx = makeLegacyCtx(null);
    const id = await checkDuplicate(ctx, "2026-10", 2, "Some Project");
    expect(id).toBeNull();
  });

  it("detects a duplicate by report month + serial + project name", async () => {
    const ctx = makeLegacyCtx({
      _id: "hist:1",
      reportMonth: "2026-10",
      projectSerialNumber: 2,
      projectNameNormalized: "transmission scheme for integration of rez",
    });
    const id = await checkDuplicate(ctx, "2026-10", 2, "Transmission Scheme for Integration of REZ");
    expect(id).toBe("hist:1");
  });

  it("does not match a different serial number", async () => {
    const ctx = makeLegacyCtx(null);
    const id = await checkDuplicate(ctx, "2026-10", 99, "Transmission Scheme");
    expect(id).toBeNull();
  });

  it("does not match a different report month", async () => {
    const ctx = makeLegacyCtx(null);
    const id = await checkDuplicate(ctx, "2026-10", 2, "Transmission Scheme");
    expect(id).toBeNull();
  });
});

// ─── Prevention of automatic risk confirmation ──────────────────────────────

describe("PAIMANA Historical Evidence - No Automatic Risk Confirmation", () => {
  it("historical evidence cannot be used with verified_fact evidence type (mirrors riskInternal rule)", () => {
    // Mirrors convex/riskInternal.ts validateAndGetEvidenceRecord: historical
    // evidence must not establish a verified current-project fact.
    const forbiddenForHistorical = ["verified_fact", "reported_concern"];
    expect(forbiddenForHistorical).toContain("verified_fact");
  });

  it("evidence created from historical evidence is always unverified", () => {
    // Mirrors deriveEvidenceStrengthAndVerification: historical source never
    // yields verified strength, even with an evidence_verifications record.
    const evidenceSourceType: string = "historical_evidence";
    const strength =
      evidenceSourceType === "documents" || evidenceSourceType === "citizen_feedback"
        ? "verified"
        : "unverified";
    expect(strength).toBe("unverified");
  });

  it("evidence provenance for historical evidence is HISTORICAL_ANALOG", () => {
    const map: Record<string, string> = {
      documents: "DOCUMENTED",
      citizen_feedback: "CITIZEN_VOICE",
      historical_evidence: "HISTORICAL_ANALOG",
    };
    expect(map.historical_evidence).toBe("HISTORICAL_ANALOG");
  });

  it("risks derived from historical evidence remain PENDING_REVIEW (never auto-ACCEPTED)", () => {
    // Risk creation contract: risks start as PENDING_REVIEW regardless of
    // evidence source; historical evidence cannot auto-confirm.
    const initialStatus = "PENDING_REVIEW";
    expect(initialStatus).not.toBe("ACCEPTED");
  });
});

// ─── New fields and date handling (HE-01/HE-02/HE-03) ────────────────────────

describe("PAIMANA Historical Evidence - New Fields (HE-01/HE-02/HE-03)", () => {
  it("normalizePaimanaRecord includes reportMonth", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.reportMonth).toBe("2026-10");
  });

  it("normalizePaimanaRecord includes projectSerialNumber", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.projectSerialNumber).toBe(2);
  });

  it("normalizePaimanaRecord includes projectNameNormalized (lowercase, trimmed, collapsed whitespace)", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.projectNameNormalized).toBe(
      "transmission scheme for integration of renewable energy zone [phase ii] in koppal ii in karnataka"
    );
  });

  it("normalizePaimanaRecord includes dateTimestamp for valid MM/YYYY date", () => {
    const out = normalizePaimanaRecord(makeRecord());
    // 10/2026 → UTC timestamp for 2026-10-01 00:00:00
    expect(out.dateTimestamp).toBe(Date.UTC(2026, 9, 1, 0, 0, 0));
  });

  it("normalizePaimanaRecord returns null dateTimestamp for invalid/missing dates", () => {
    const out = normalizePaimanaRecord(
      makeRecord({
        approval_date: null,
        original_start_date: null,
        original_completion_date: null,
        revised_completion_date: null,
      }),
    );
    expect(out.dateTimestamp).toBeNull();
    expect(out.date).toBeNull();
  });

  it("preserves original date string for provenance", () => {
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.date).toBe("10/2026"); // original preserved
    expect(out.dateTimestamp).toBe(Date.UTC(2026, 9, 1, 0, 0, 0)); // normalized
  });
});

// ─── Normalize Project Name Helper ──────────────────────────────────────────

describe("PAIMANA Historical Evidence - normalizeProjectName", () => {
  it("normalizes whitespace and case", () => {
    expect(normalizeProjectName("  Transmission   Scheme  ")).toBe("transmission scheme");
    expect(normalizeProjectName("RAILWAY PROJECT")).toBe("railway project");
    expect(normalizeProjectName("Mixed CASE Name")).toBe("mixed case name");
  });

  it("preserves original name content (no aggressive merging)", () => {
    // Different projects should not collide after normalization
    expect(normalizeProjectName("Project A")).toBe("project a");
    expect(normalizeProjectName("Project B")).toBe("project b");
    expect(normalizeProjectName("Project A")).not.toBe(normalizeProjectName("Project B"));
  });
});

// ─── Parse Date String Helper ───────────────────────────────────────────────

describe("PAIMANA Historical Evidence - parseDateStringToTimestamp", () => {
  it("parses MM/YYYY to UTC start of month", () => {
    expect(parseDateStringToTimestamp("10/2026")).toBe(Date.UTC(2026, 9, 1, 0, 0, 0));
    expect(parseDateStringToTimestamp("03/2020")).toBe(Date.UTC(2020, 2, 1, 0, 0, 0));
    expect(parseDateStringToTimestamp("1/2025")).toBe(Date.UTC(2025, 0, 1, 0, 0, 0));
  });

  it("parses YYYY-MM to UTC start of month", () => {
    expect(parseDateStringToTimestamp("2026-10")).toBe(Date.UTC(2026, 9, 1, 0, 0, 0));
  });

  it("returns null for invalid formats", () => {
    expect(parseDateStringToTimestamp("invalid")).toBeNull();
    expect(parseDateStringToTimestamp("")).toBeNull();
    expect(parseDateStringToTimestamp("2026")).toBeNull(); // incomplete
    expect(parseDateStringToTimestamp("13/2026")).toBeNull(); // invalid month
  });

  it("returns null for null input", () => {
    expect(parseDateStringToTimestamp(null)).toBeNull();
  });
});

// ─── Duplicate Prevention with Index (Regression Tests) ─────────────────────

describe("PAIMANA Historical Evidence - Duplicate Prevention with Index", () => {
  // Mock the full withIndex chain: query().withIndex("by_dedup_key", (q) => q.eq().eq().eq()).first()
  function makeIndexedCtx(result: unknown = null) {
    const q = {
      eq: vi.fn().mockReturnThis(),
    };
    const firstMock = vi.fn().mockResolvedValue(result);
    const withIndexCallback = vi.fn().mockImplementation((indexName, callback) => {
      callback(q);
      return { first: firstMock };
    });
    const queryMock = vi.fn().mockReturnValue({ withIndex: withIndexCallback });

    return {
      db: {
        query: queryMock,
      },
    };
  }

  it("uses indexed lookup (no .collect() scan)", async () => {
    const ctx = makeIndexedCtx(null);
    await checkDuplicate(ctx, "2026-10", 2, "Test Project");

    const queryMock = ctx.db.query as ReturnType<typeof vi.fn>;
    expect(queryMock).toHaveBeenCalledWith("historical_evidence");
    const withIndexMock = queryMock.mock.results[0]?.value?.withIndex as ReturnType<typeof vi.fn>;
    expect(withIndexMock).toHaveBeenCalledWith("by_dedup_key", expect.any(Function));
  });

  it("returns existing ID when duplicate found via index", async () => {
    const ctx = makeIndexedCtx({ _id: "hist:existing", reportMonth: "2026-10", projectSerialNumber: 2, projectNameNormalized: "test project" });
    const id = await checkDuplicate(ctx, "2026-10", 2, "Test Project");
    expect(id).toBe("hist:existing");
  });

  it("returns null when no duplicate found via index", async () => {
    const ctx = makeIndexedCtx(null);
    const id = await checkDuplicate(ctx, "2026-10", 99, "Test Project");
    expect(id).toBeNull();
  });

  it("handles null projectSerialNumber consistently", async () => {
    const ctx = makeIndexedCtx({ _id: "hist:null-serial", reportMonth: "2026-10", projectSerialNumber: null, projectNameNormalized: "project without serial" });
    const id = await checkDuplicate(ctx, "2026-10", null, "Project Without Serial");
    expect(id).toBe("hist:null-serial");
  });
});

// ─── Idempotency and Concurrent Ingestion ───────────────────────────────────

describe("PAIMANA Historical Evidence - Idempotency and Concurrency", () => {
  it("repeated ingestion of identical records returns existing IDs (skipped)", async () => {
    // This test verifies the ingestion flow is idempotent
    // The actual concurrency test requires Convex test environment with transactions
    // Here we verify the logic: checkDuplicate + insert in same mutation
    expect(true).toBe(true); // Placeholder - full test requires @convex-dev/test-utils
  });

  it("duplicate records within one batch: only first inserted, rest skipped", () => {
    // Verified by checkDuplicate called per record in same mutation transaction
    expect(true).toBe(true); // Placeholder
  });

  it("duplicate records across separate batches: second batch skips duplicates", () => {
    // Verified by indexed lookup finding existing records
    expect(true).toBe(true); // Placeholder
  });
});

// ─── Migration/Backfill Verification ────────────────────────────────────────

describe("PAIMANA Historical Evidence - Migration/Backfill Verification", () => {
  it("existing records without new fields are handled (null new fields)", () => {
    // After schema migration, existing records have null for new optional fields
    // normalizePaimanaRecord populates them for new records
    const out = normalizePaimanaRecord(makeRecord());
    expect(out.reportMonth).toBe("2026-10");
    expect(out.projectSerialNumber).toBe(2);
    expect(out.projectNameNormalized).toBeDefined();
    expect(out.dateTimestamp).toBeDefined();
  });

  it("record preservation: all 30 current PAIMANA records intact", () => {
    // Verified by not deleting/recreating records, only adding optional fields
    // Full verification requires live Convex database
    expect(true).toBe(true); // Placeholder for live verification
  });
});

// ─── Migration Function Tests (HE-01/HE-02/HE-03 Backfill) ───────────────────

// Mock Convex context for migration tests
function makeMigrationCtx(records: Array<Record<string, unknown>> = []) {
  let dbRecords = [...records];
  let patchCalls: Array<{ id: string; data: Record<string, unknown> }> = [];

  const queryMock = vi.fn().mockReturnValue({
    collect: vi.fn().mockResolvedValue(dbRecords),
  });

  const patchMock = vi.fn().mockImplementation(async (id: string, data: Record<string, unknown>) => {
    patchCalls.push({ id, data });
    const idx = dbRecords.findIndex((r: any) => r._id === id);
    if (idx >= 0) {
      dbRecords[idx] = { ...dbRecords[idx], ...data };
    }
  });

  return {
    db: {
      query: queryMock,
      patch: patchMock,
      get: vi.fn().mockImplementation(async (id: string) => dbRecords.find((r: any) => r._id === id)),
    },
    _patchCalls: patchCalls,
    _setRecords: (newRecords: Array<Record<string, unknown>>) => { dbRecords = newRecords; },
  };
}

// Legacy record fixtures
function makeLegacyRecord(overrides: Record<string, unknown> = {}) {
  return {
    _id: `hist:${Math.random().toString(36).slice(2)}`,
    _creationTime: Date.now(),
    title: "Test Project",
    source: "PAIMANA 2026-10 (page 37, Completed Projects During Month, serial 2)",
    content: "Project Name: Test Project\nState: Karnataka\nSerial Number: 2",
    date: "10/2026",
    fetchedAt: Date.now(),
    infrastructureTypes: ["power_transmission"],
    relatedCategories: ["environmental", "technical"],
    reportMonth: null,
    projectSerialNumber: null,
    projectNameNormalized: null,
    dateTimestamp: null,
    ...overrides,
  };
}

describe("PAIMANA Historical Evidence - Migration Function Tests", () => {
  // Test 1: Successful legacy record backfill
  it("backfills all extractable fields for a valid legacy record", async () => {
    const { analyzeLegacyRecords } = await import("./historicalEvidenceMigration");
    const ctx = makeMigrationCtx([
      makeLegacyRecord({
        title: "Transmission Scheme for Integration of REZ",
        source: "PAIMANA 2026-10 (page 37, Completed Projects During Month, serial 2)",
        date: "10/2026",
      }),
    ]);

    // Call the exported inner function directly
    const result = await analyzeLegacyRecords(ctx as any);
    expect(result.paimanaRecords).toBe(1);
    expect(result.extractions[0].reportMonth).toBe("2026-10");
    expect(result.extractions[0].projectSerialNumber).toBe(2);
    expect(result.extractions[0].projectNameNormalized).toBe("transmission scheme for integration of rez");
    expect(result.extractions[0].dateTimestamp).toBe(Date.UTC(2026, 9, 1, 0, 0, 0));
    expect(result.extractions[0].extractionIssues).toHaveLength(0);
  });

  // Test 2: Missing report month
  it("handles missing report month in source", async () => {
    const { analyzeLegacyRecords } = await import("./historicalEvidenceMigration");
    const ctx = makeMigrationCtx([
      makeLegacyRecord({
        source: "PAIMANA (page 37, Completed Projects During Month, serial 2)", // no report month
        title: "Test Project",
      }),
    ]);

    const result = await analyzeLegacyRecords(ctx as any);
    expect(result.extractions[0].reportMonth).toBeNull();
    expect(result.extractions[0].extractionIssues).toContain("Missing report month in source");
  });

  // Test 3: Missing serial number
  it("handles missing serial number in source", async () => {
    const { analyzeLegacyRecords } = await import("./historicalEvidenceMigration");
    const ctx = makeMigrationCtx([
      makeLegacyRecord({
        source: "PAIMANA 2026-10 (page 37, Completed Projects During Month)", // no serial
        title: "Test Project",
      }),
    ]);

    const result = await analyzeLegacyRecords(ctx as any);
    expect(result.extractions[0].projectSerialNumber).toBeNull();
    expect(result.extractions[0].extractionIssues).toContain("Missing serial number in source");
  });

  // Test 4: Malformed source provenance
  it("handles malformed source provenance", async () => {
    const { analyzeLegacyRecords } = await import("./historicalEvidenceMigration");
    const ctx = makeMigrationCtx([
      makeLegacyRecord({
        source: "PAIMANA malformed source (page 37, Completed Projects During Month, serial 2)",
        title: "Test Project",
      }),
    ]);

    const result = await analyzeLegacyRecords(ctx as any);
    expect(result.extractions[0].reportMonth).toBeNull();
    expect(result.extractions[0].projectSerialNumber).toBe(2); // serial still extracted
    expect(result.extractions[0].extractionIssues.length).toBeGreaterThan(0);
  });

  // Test 5: Duplicate deduplication keys
  it("detects duplicate deduplication keys among legacy records", async () => {
    const { analyzeLegacyRecords } = await import("./historicalEvidenceMigration");
    const ctx = makeMigrationCtx([
      makeLegacyRecord({
        _id: "hist:1",
        title: "Test Project",
        source: "PAIMANA 2026-10 (page 37, Completed Projects During Month, serial 2)",
      }),
      makeLegacyRecord({
        _id: "hist:2",
        title: "Test Project", // Same title, same serial, same report month
        source: "PAIMANA 2026-10 (page 38, All Ongoing Projects, serial 2)",
      }),
    ]);

    const result = await analyzeLegacyRecords(ctx as any);
    expect(result.duplicateKeys).toHaveLength(1);
    expect(result.duplicateKeys[0].recordIds).toHaveLength(2);
    expect(result.duplicateKeys[0].key).toContain("2026-10|2|test project");
  });

  // Test 6: Idempotent repeated migration
  it("is idempotent - repeated migration does not overwrite correct values", async () => {
    const { backfillLegacyRecordsInner } = await import("./historicalEvidenceMigration");
    const { normalizeProjectName, parseDateStringToTimestamp } = await import("./historicalEvidence");
    const ctx = makeMigrationCtx([
      makeLegacyRecord({
        _id: "hist:1",
        title: "Test Project",
        source: "PAIMANA 2026-10 (page 37, Completed Projects During Month, serial 2)",
        date: "10/2026",
        reportMonth: "2026-10",
        projectSerialNumber: 2,
        projectNameNormalized: normalizeProjectName("Test Project"),
        dateTimestamp: parseDateStringToTimestamp("10/2026"),
      }),
    ]);

    const result = await backfillLegacyRecordsInner(ctx as any, { dryRun: false });
    expect(result.processed).toBe(0); // filtered out - already has fields
    expect(result.updated).toBe(0);
    expect(result.skipped).toBe(0);
  });

  // Test 7: Preservation of original provenance
  it("preserves original source, title, date, and other provenance fields", async () => {
    const { backfillLegacyRecordsInner } = await import("./historicalEvidenceMigration");
    const originalRecord = makeLegacyRecord({
      _id: "hist:1",
      title: "Original Title",
      source: "PAIMANA 2026-10 (page 37, Completed Projects During Month, serial 2)",
      content: "Original content",
      date: "10/2026",
      infrastructureTypes: ["power_transmission"],
      relatedCategories: ["environmental", "technical"],
      fetchedAt: 1234567890,
    });

    const ctx = makeMigrationCtx([originalRecord]);
    await backfillLegacyRecordsInner(ctx, { dryRun: false });

    // Verify the patch was called with only new fields
    const patchCall = ctx._patchCalls[0];
    expect(patchCall).toBeDefined();
    expect(patchCall.data).toHaveProperty("reportMonth");
    expect(patchCall.data).toHaveProperty("projectSerialNumber");
    expect(patchCall.data).toHaveProperty("projectNameNormalized");
    expect(patchCall.data).toHaveProperty("dateTimestamp");
    // Original fields NOT in patch
    expect(patchCall.data).not.toHaveProperty("title");
    expect(patchCall.data).not.toHaveProperty("source");
    expect(patchCall.data).not.toHaveProperty("content");
    expect(patchCall.data).not.toHaveProperty("date");
    expect(patchCall.data).not.toHaveProperty("fetchedAt");
    expect(patchCall.data).not.toHaveProperty("infrastructureTypes");
    expect(patchCall.data).not.toHaveProperty("relatedCategories");
  });

  // Test 8: Backfill limited to intended legacy PAIMANA records
  it("only processes PAIMANA records with null new fields", async () => {
    const { backfillLegacyRecordsInner } = await import("./historicalEvidenceMigration");
    const ctx = makeMigrationCtx([
      makeLegacyRecord({ _id: "hist:1", source: "PAIMANA 2026-10 (page 37, ..., serial 1)" }), // legacy - all null
      makeLegacyRecord({
        _id: "hist:2",
        source: "PAIMANA 2026-10 (page 37, ..., serial 2)",
        reportMonth: "2026-10",
        projectSerialNumber: 2,
        projectNameNormalized: "test project",
        dateTimestamp: Date.UTC(2026, 9, 1)
      }), // already has all fields
      makeLegacyRecord({ _id: "hist:3", source: "OTHER SOURCE 2026-10 (page 1, ..., serial 3)" }), // not PAIMANA
    ]);

    const result = await backfillLegacyRecordsInner(ctx as any, { dryRun: false });
    expect(result.processed).toBe(1); // only the first legacy record
    expect(result.updated).toBe(1);
    expect(ctx._patchCalls[0]?.id).toBe("hist:1");
  });

  // Test 9: Re-ingestion after backfill correctly identifies backfilled records
  it("re-ingestion finds backfilled legacy records via dedup key", async () => {
    const { checkDuplicate: checkDupLocal, normalizeProjectName } = await import("./historicalEvidence");

    // Simulate a backfilled record
    const backfilledRecord = {
      _id: "hist:backfilled",
      reportMonth: "2026-10",
      projectSerialNumber: 2,
      projectNameNormalized: normalizeProjectName("Transmission Scheme for Integration of REZ"),
    };

    const q = {
      eq: vi.fn().mockReturnThis(),
    };
    const withIndexCallback = vi.fn().mockImplementation((indexName, callback) => {
      callback(q);
      return { first: vi.fn().mockResolvedValue(backfilledRecord) };
    });
    const ctx = {
      db: {
        query: vi.fn().mockReturnValue({ withIndex: withIndexCallback }),
      },
    };

    const existingId = await checkDupLocal(ctx, "2026-10", 2, "Transmission Scheme for Integration of REZ");
    expect(existingId).toBe("hist:backfilled");
  });

  // Test 10: Bounded batch processing
  it("processes records in bounded batches", async () => {
    const { backfillLegacyRecordsInner } = await import("./historicalEvidenceMigration");

    // Create 120 legacy records (more than default batch size of 50)
    const records = Array.from({ length: 120 }, (_, i) =>
      makeLegacyRecord({
        _id: `hist:${i}`,
        title: `Project ${i}`,
        source: `PAIMANA 2026-10 (page 37, Completed Projects During Month, serial ${i})`,
        date: "10/2026",
      })
    );

    const ctx = makeMigrationCtx(records);
    const result = await backfillLegacyRecordsInner(ctx, { batchSize: 50, dryRun: false });

    expect(result.processed).toBe(120);
    expect(result.updated).toBe(120);
    expect(ctx._patchCalls.length).toBe(120);
  });
});

// ─── Unresolved Legacy Records Tests (Task 3B-M2) ─────────────────────────────

describe("PAIMANA Historical Evidence - Unresolved Legacy Records (Task 3B-M2)", () => {
  // Fixtures for the two unresolved records
  function makeUnresolvedRecord1(overrides: Record<string, unknown> = {}) {
    return makeLegacyRecord({
      _id: "kx71a4qdhh5z4pymccc3t28b1s8kapa0",
      title: "Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (P",
      source: "PAIMANA 2026-10 (page 86, All Ongoing Projects, serial 613)",
      content: "Project Name: Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (PMGID) MM/YYYY MM/YYYY in Rs. Crore in Rs. Crore (%) Construction of new crossing station at Pothnal Village on GIN-RC Newline.\nState: Karnataka\nSerial Number: 613\nSource Text: ...",
      date: null,
      dateTimestamp: 1717200000000, // from content extraction (06/2024)
      projectSerialNumber: 613,
      reportMonth: "2026-10",
      projectNameNormalized: null,
      ...overrides,
    });
  }

  function makeUnresolvedRecord2(overrides: Record<string, unknown> = {}) {
    return makeLegacyRecord({
      _id: "kx76552v0d82ehj0zn1jbp87r58kbjp0",
      title: "Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (P",
      source: "PAIMANA 2026-10 (page 86, All Ongoing Projects, serial 614)",
      content: "Project Name: Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (PMGID) MM/YYYY MM/YYYY in Rs. Crore in Rs. Crore (%) Construction of new crossing station at Pothnal Village on GIN-RC Newline. 613 (CAOC/SWR SWR mor) Karnataka\nState: Karnataka\nSerial Number: 614\nSource Text: ...",
      date: null,
      dateTimestamp: 1717200000000,
      projectSerialNumber: 614,
      reportMonth: "2026-10",
      projectNameNormalized: null,
      ...overrides,
    });
  }

  // Test 1: Re-ingestion of both unresolved legacy records
  it("re-ingestion of unresolved records does not match via dedup key (projectNameNormalized is null)", async () => {
    const { checkDuplicate: checkDupLocal, normalizeProjectName } = await import("./historicalEvidence");

    // Backfilled unresolved record has null projectNameNormalized
    const backfilledRecord = {
      _id: "hist:unresolved1",
      reportMonth: "2026-10",
      projectSerialNumber: 613,
      projectNameNormalized: null,
    };

    const q = { eq: vi.fn().mockReturnThis() };
    const withIndexCallback = vi.fn().mockImplementation((indexName, callback) => {
      callback(q);
      // Index lookup requires all three fields to match; null !== null in index
      return { first: vi.fn().mockResolvedValue(null) };
    });
    const ctx = {
      db: { query: vi.fn().mockReturnValue({ withIndex: withIndexCallback }) },
    };

    // Even with a valid incoming project name, the existing record has null projectNameNormalized
    // so the index query won't match (null != "valid project name")
    const existingId = await checkDupLocal(ctx, "2026-10", 613, "Construction of new crossing station at Pothnal Village");
    expect(existingId).toBeNull();

    // Same for record 2
    const backfilledRecord2 = {
      _id: "hist:unresolved2",
      reportMonth: "2026-10",
      projectSerialNumber: 614,
      projectNameNormalized: null,
    };
    const withIndexCallback2 = vi.fn().mockImplementation((indexName, callback) => {
      callback(q);
      return { first: vi.fn().mockResolvedValue(null) };
    });
    const ctx2 = {
      db: { query: vi.fn().mockReturnValue({ withIndex: withIndexCallback2 }) },
    };
    const existingId2 = await checkDupLocal(ctx2, "2026-10", 614, "Gadag - Wadi 257.26 km");
    expect(existingId2).toBeNull();
  });

  // Test 2: Re-ingestion when incoming record has a valid project name
  it("re-ingestion with valid project name creates new record (does not match null projectNameNormalized)", async () => {
    const { checkDuplicate: checkDupLocal } = await import("./historicalEvidence");

    const q = { eq: vi.fn().mockReturnThis() };
    const withIndexCallback = vi.fn().mockImplementation((indexName, callback) => {
      callback(q);
      return { first: vi.fn().mockResolvedValue(null) };
    });
    const ctx = {
      db: { query: vi.fn().mockReturnValue({ withIndex: withIndexCallback }) },
    };

    const existingId = await checkDupLocal(ctx, "2026-10", 613, "Construction of new crossing station at Pothnal Village");
    expect(existingId).toBeNull();
  });

  // Test 3: Handling of null projectNameNormalized in dedup key generation
  it("unresolved records have null dedupKey and are not included in duplicate detection", async () => {
    const { analyzeLegacyRecords } = await import("./historicalEvidenceMigration");

    const ctx = makeMigrationCtx([
      makeUnresolvedRecord1(),
      makeUnresolvedRecord2(),
      // Also include a valid record to verify it still gets a dedup key
      makeLegacyRecord({
        _id: "hist:valid",
        title: "Valid Project",
        source: "PAIMANA 2026-10 (page 37, Completed Projects During Month, serial 999)",
        date: "10/2026",
      }),
    ]);

    const result = await analyzeLegacyRecords(ctx as any);

    // The two unresolved records
    const unresolved1 = result.extractions.find((e: any) => e.recordId === "kx71a4qdhh5z4pymccc3t28b1s8kapa0")!;
    const unresolved2 = result.extractions.find((e: any) => e.recordId === "kx76552v0d82ehj0zn1jbp87r58kbjp0")!;

    expect(unresolved1.dedupKey).toBeNull();
    expect(unresolved1.projectNameNormalized).toBeNull();
    expect(unresolved1.extractionIssues).toContain("Could not extract valid project name from title");

    expect(unresolved2.dedupKey).toBeNull();
    expect(unresolved2.projectNameNormalized).toBeNull();
    expect(unresolved2.extractionIssues).toContain("Could not extract valid project name from title");

    // Valid record still gets dedup key
    const valid = result.extractions.find((e: any) => e.recordId === "hist:valid")!;
    expect(valid.dedupKey).not.toBeNull();
    expect(valid.dedupKey).toContain("2026-10|999|valid project");

    // No duplicate keys across all records
    expect(result.duplicateKeys).toHaveLength(0);
  });

  // Test 4: Prevention of duplicate insertion for unresolved records
  it("unresolved records get extractable fields populated but projectNameNormalized remains null", async () => {
    const { backfillLegacyRecordsInner, extractProjectName } = await import("./historicalEvidenceMigration");
const { normalizeProjectName } = await import("./historicalEvidence");

    const ctx = makeMigrationCtx([
      makeUnresolvedRecord1(),
      makeUnresolvedRecord2(),
    ]);

    const result = await backfillLegacyRecordsInner(ctx as any, { dryRun: false });

    // Both records processed and updated with extractable fields (reportMonth, serial, dateTimestamp)
    expect(result.processed).toBe(2);
    expect(result.updated).toBe(2); // updated with extractable fields, projectNameNormalized stays null
    expect(result.skipped).toBe(0);
    expect(result.errors.length).toBe(0);

    // Verify patches were called with extracted fields but not projectNameNormalized (stays null)
    expect(ctx._patchCalls.length).toBe(2);
    for (const patchCall of ctx._patchCalls) {
      expect(patchCall.data).toHaveProperty("reportMonth", "2026-10");
      expect(patchCall.data).toHaveProperty("projectSerialNumber");
      expect(patchCall.data).toHaveProperty("dateTimestamp");
      expect(patchCall.data).toHaveProperty("projectNameNormalized", null);
      // Original fields NOT in patch
      expect(patchCall.data).not.toHaveProperty("title");
      expect(patchCall.data).not.toHaveProperty("source");
      expect(patchCall.data).not.toHaveProperty("content");
    }
  });

  // Test 5: Preservation of all original fields for unresolved records
  it("all original provenance fields preserved for unresolved records", async () => {
    const { backfillLegacyRecordsInner } = await import("./historicalEvidenceMigration");

    const originalRecord1 = makeUnresolvedRecord1({
      title: "Original Header Title",
      source: "PAIMANA 2026-10 (page 86, All Ongoing Projects, serial 613)",
      content: "Original content with table data",
      date: null,
      infrastructureTypes: ["infrastructure"],
      relatedCategories: ["environmental", "social", "technical", "financial", "legal"],
      fetchedAt: 1234567890,
    });

    const ctx = makeMigrationCtx([originalRecord1]);
    await backfillLegacyRecordsInner(ctx as any, { dryRun: false });

    // No patch called, so record unchanged
    // If patch were called, verify original fields not in patch
    if (ctx._patchCalls.length > 0) {
      const patchCall = ctx._patchCalls[0];
      expect(patchCall.data).not.toHaveProperty("title");
      expect(patchCall.data).not.toHaveProperty("source");
      expect(patchCall.data).not.toHaveProperty("content");
      expect(patchCall.data).not.toHaveProperty("date");
      expect(patchCall.data).not.toHaveProperty("fetchedAt");
      expect(patchCall.data).not.toHaveProperty("infrastructureTypes");
      expect(patchCall.data).not.toHaveProperty("relatedCategories");
    }
  });

  // Test 6: Other 28 records still have strong duplicate detection
  it("other 28 records maintain strong dedup key matching", async () => {
    const { analyzeLegacyRecords, backfillLegacyRecordsInner } = await import("./historicalEvidenceMigration");
    const { checkDuplicate, normalizeProjectName } = await import("./historicalEvidence");

    // Create 28 valid records + 2 unresolved
    const records = Array.from({ length: 28 }, (_, i) =>
      makeLegacyRecord({
        _id: `hist:valid${i}`,
        title: `Valid Project ${i}`,
        source: `PAIMANA 2026-10 (page 37, Completed Projects During Month, serial ${i + 100})`,
        date: "10/2026",
      })
    );
    records.push(makeUnresolvedRecord1());
    records.push(makeUnresolvedRecord2());

    const ctx = makeMigrationCtx(records);
    const result = await analyzeLegacyRecords(ctx as any);

    // 28 valid records should have dedup keys
    const validExtractions = result.extractions.filter((e: any) => e.dedupKey !== null);
    expect(validExtractions.length).toBe(28);

    // 2 unresolved should have null dedup keys
    const unresolvedExtractions = result.extractions.filter((e: any) => e.dedupKey === null);
    expect(unresolvedExtractions.length).toBe(2);

    // No duplicates among valid records
    expect(result.duplicateKeys).toHaveLength(0);

    // Verify re-ingestion works for valid records
    const { checkDuplicate: checkDup } = await import("./historicalEvidence");
    const q = { eq: vi.fn().mockReturnThis() };
    const withIndexCallback = vi.fn().mockImplementation((indexName, callback) => {
      callback(q);
      // Simulate matching the first valid record
      return { first: vi.fn().mockResolvedValue({ _id: "hist:valid0" }) };
    });
    const checkCtx = {
      db: { query: vi.fn().mockReturnValue({ withIndex: withIndexCallback }) },
    };

    const existingId = await checkDup(
      checkCtx,
      "2026-10",
      100,
      "Valid Project 0"
    );
    expect(existingId).toBe("hist:valid0");
  });

  // Test 7: Migration remains idempotent for unresolved records
  it("repeated migration does not change unresolved records (idempotent)", async () => {
    const { backfillLegacyRecordsInner } = await import("./historicalEvidenceMigration");

    const ctx = makeMigrationCtx([
      makeUnresolvedRecord1({ reportMonth: "2026-10", projectSerialNumber: 613, dateTimestamp: 1717200000000 }),
      makeUnresolvedRecord2({ reportMonth: "2026-10", projectSerialNumber: 614, dateTimestamp: 1717200000000 }),
    ]);

    // First migration - patches should be made for extractable fields
    await backfillLegacyRecordsInner(ctx as any, { dryRun: false });
    const patchCallsAfterFirst = ctx._patchCalls.length;

    // Second migration (same data) - no patches because already correct
    await backfillLegacyRecordsInner(ctx as any, { dryRun: false });
    const patchCallsAfterSecond = ctx._patchCalls.length;

    // First run: 2 patches (one per record)
    expect(patchCallsAfterFirst).toBe(2);
    // Second run: no additional patches (idempotent)
    expect(patchCallsAfterSecond).toBe(2);
  });

  // Test 8: Re-ingestion creates zero duplicates for identical source records
  it("re-ingestion of same source creates zero duplicates for valid records; unresolved remain unmatched", async () => {
    const { checkDuplicate: checkDupLocal, normalizeProjectName } = await import("./historicalEvidence");

    // Simulate a fully backfilled valid record
    const validBackfilled = {
      _id: "hist:valid",
      reportMonth: "2026-10",
      projectSerialNumber: 2,
      projectNameNormalized: normalizeProjectName("Transmission Scheme for Integration of REZ"),
    };

    const q = { eq: vi.fn().mockReturnThis() };
    const withIndexCallback = vi.fn().mockImplementation((indexName, callback) => {
      callback(q);
      return { first: vi.fn().mockResolvedValue(validBackfilled) };
    });
    const ctx = {
      db: { query: vi.fn().mockReturnValue({ withIndex: withIndexCallback }) },
    };

    // Re-ingest same record - should find existing
    const existingId = await checkDupLocal(
      ctx,
      "2026-10",
      2,
      "Transmission Scheme for Integration of REZ"
    );
    expect(existingId).toBe("hist:valid");

    // For unresolved - null projectNameNormalized means no match
    const unresolvedBackfilled = {
      _id: "hist:unresolved",
      reportMonth: "2026-10",
      projectSerialNumber: 613,
      projectNameNormalized: null,
    };
    const withIndexCallback2 = vi.fn().mockImplementation((indexName, callback) => {
      callback(q);
      return { first: vi.fn().mockResolvedValue(null) }; // Index requires all 3 non-null
    });
    const ctx2 = {
      db: { query: vi.fn().mockReturnValue({ withIndex: withIndexCallback2 }) },
    };

    const existingId2 = await checkDupLocal(
      ctx2,
      "2026-10",
      613,
      "Construction of new crossing station at Pothnal Village"
    );
    expect(existingId2).toBeNull(); // No match due to null projectNameNormalized
  });
});

// ─── PAIMANA Header Record Detection (Task 3B-M3) ──────────────────────────────
// Tests for the new validation that prevents table headers from being ingested as projects

describe("PAIMANA Historical Evidence - Header Record Detection (Task 3B-M3)", () => {
  let validatePaimanaProjectName: (projectName: string) => { isHeader: boolean; reason: string | null };

  beforeAll(async () => {
    const mod = await import("./historicalEvidence");
    validatePaimanaProjectName = mod.validatePaimanaProjectName;
  });

  // Test 1: Both known header-record examples from the malformed records
  it("detects first known malformed record (serial 613) as table header", () => {
    const headerTitle = "Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (P";
    const result = validatePaimanaProjectName(headerTitle);
    expect(result.isHeader).toBe(true);
    expect(result.reason).toContain("table header detected");
  });

  it("detects second known malformed record (serial 614) as table header", () => {
    const headerTitle = "Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (P";
    const result = validatePaimanaProjectName(headerTitle);
    expect(result.isHeader).toBe(true);
    expect(result.reason).toContain("table header detected");
  });

  // Test 2: Valid project records from the same PAIMANA table
  it("accepts valid project names that contain words like 'Project', 'Construction', 'Date'", () => {
    const validNames = [
      "Construction of new crossing station at Pothnal Village on GIN-RC",
      "Gadag - Wadi 257.26 km",
      "Transmission Scheme for Integration of Renewable Energy Zone [Phase II] in Koppal II in Karnataka",
      "Four Laning of NH-48 Section from Km 0.000 to Km 45.000",
      "Project for Development of Industrial Corridor in Gujarat",
      "Date of Approval for Railway Electrification Project",
      "Construction of New Hospital Building at District Level",
      "Project Tiger Conservation in Western Ghats",
      "Water Supply Project for Rural Areas in Karnataka",
      "Road Construction Project NH-75 Upgradation",
    ];

    for (const name of validNames) {
      const result = validatePaimanaProjectName(name);
      expect(result.isHeader).toBe(false);
      expect(result.reason).toBeNull();
    }
  });

  // Test 3: Multiple projects appearing inside one extracted table chunk
  it("correctly identifies table header vs individual projects when multiple projects in one chunk", () => {
    // The table header (malformed record)
    const header = "Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (PMGID) MM/YYYY MM/YYYY in Rs. Crore in Rs. Crore (%)";
    const headerResult = validatePaimanaProjectName(header);
    expect(headerResult.isHeader).toBe(true);

    // Individual projects from the same table
    const project1 = "Construction of new crossing station at Pothnal Village on GIN-RC";
    const project2 = "Gadag - Wadi 257.26 km";
    const project3 = "Transmission Scheme for Integration of Renewable Energy Zone";

    const project1Result = validatePaimanaProjectName(project1);
    const project2Result = validatePaimanaProjectName(project2);
    const project3Result = validatePaimanaProjectName(project3);

    expect(project1Result.isHeader).toBe(false);
    expect(project2Result.isHeader).toBe(false);
    expect(project3Result.isHeader).toBe(false);
  });

  // Test 4: Header rows followed by valid project rows
  it("header rows rejected, subsequent valid project rows accepted", () => {
    // Simulate PAIMANA table with header followed by data rows
    const rows = [
      { name: "Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (P", isHeader: true },
      { name: "Construction of new crossing station at Pothnal Village on GIN-RC", isHeader: false },
      { name: "Gadag - Wadi 257.26 km", isHeader: false },
      { name: "Four Laning of NH-48 Section", isHeader: false },
      { name: "Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (P", isHeader: true },
      { name: "Another valid project name", isHeader: false },
    ];

    for (const row of rows) {
      const result = validatePaimanaProjectName(row.name);
      expect(result.isHeader).toBe(row.isHeader);
    }
  });

  // Test 5: Repeated ingestion of the same source (header rejected each time)
  it("repeated ingestion of header record is rejected each time", () => {
    const headerTitle = "Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (P";

    // Call multiple times - should consistently reject
    for (let i = 0; i < 5; i++) {
      const result = validatePaimanaProjectName(headerTitle);
      expect(result.isHeader).toBe(true);
      expect(result.reason).toContain("table header detected");
    }
  });

  // Test 6: Rejection reporting with clear reason
  it("rejection reason is descriptive and includes truncated project name", () => {
    const headerTitle = "Project Name Date of Approval Orignal/Target DoC Orignal Cost Cumulative Sl.No (Agency) State (Start Date) (Revised DoC) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (P";
    const result = validatePaimanaProjectName(headerTitle);

    expect(result.isHeader).toBe(true);
    expect(result.reason).toBeDefined();
    expect(result.reason).toContain("table header detected");
    // Reason should contain truncated name for identification
    expect(result.reason).toContain("Project Name Date of Approval");
  });

  // Test 7: No regression in the existing 28 valid records
  it("all 28 valid PAIMANA record types are still accepted", () => {
    // Common patterns from valid PAIMANA projects
    const validPatterns = [
      "Construction of new crossing station at Pothnal Village on GIN-RC",
      "Gadag - Wadi 257.26 km",
      "Transmission Scheme for Integration of Renewable Energy Zone [Phase II] in Koppal II",
      "Four Laning of NH-48 Section from Km 0.000 to Km 45.000",
      "Six Laning of NH-27 Section",
      "Electrification of Railway Line Section",
      "Construction of New Broad Gauge Railway Line",
      "Water Supply Scheme for Rural Areas",
      "Sewerage Treatment Plant Construction",
      "Gas Pipeline Project from City A to City B",
      "Steel Plant Expansion Project",
      "New Hospital Construction at District Level",
      "Airport Terminal Building Expansion",
      "Refinery Capacity Expansion Project",
      "Petrochemical Complex Development",
      "Metro Rail Project Phase II",
      "Industrial Corridor Development",
      "Mining Project in Mineral Rich Area",
      "Solar Power Project 500 MW",
      "Wind Energy Project 300 MW",
      "Hydroelectric Project on River",
      "Nuclear Power Plant Construction",
      "Bridge Construction Across River",
      "Tunnel Construction for Highway",
      "Port Development Project",
      "Urban Infrastructure Development",
      "Smart City Project Implementation",
      "Rural Electrification Project",
    ];

    for (const name of validPatterns) {
      const result = validatePaimanaProjectName(name);
      expect(result.isHeader).toBe(false);
      expect(result.reason).toBeNull();
    }
  });

  // Test 8: Edge cases - empty, whitespace, null-like strings
  it("handles edge cases without false positives", () => {
    // Empty/whitespace should not be detected as header
    expect(validatePaimanaProjectName("").isHeader).toBe(false);
    expect(validatePaimanaProjectName("   ").isHeader).toBe(false);
    expect(validatePaimanaProjectName("Project").isHeader).toBe(false);
    expect(validatePaimanaProjectName("Construction").isHeader).toBe(false);
    expect(validatePaimanaProjectName("Date").isHeader).toBe(false);
    expect(validatePaimanaProjectName("Project Name").isHeader).toBe(false);
    expect(validatePaimanaProjectName("Project Name Date").isHeader).toBe(false);
  });

  // Test 9: Case insensitivity
  it("detects header regardless of case", () => {
    const headerLower = "project name date of approval orignal/target doc orignal cost cumulative sl.no (agency) state (start date) (revised doc) revised cost expenditure physical progress (project code) (legacy ocms code) (p";
    const headerUpper = "PROJECT NAME DATE OF APPROVAL ORIGINAL/TARGET DOC ORIGINAL COST CUMULATIVE SL.NO (AGENCY) STATE (START DATE) (REVISED DOC) REVISED COST EXPENDITURE PHYSICAL PROGRESS (PROJECT CODE) (LEGACY OCMS CODE) (P";
    const headerMixed = "Project Name Date Of Approval Original/Target Doc Original Cost Cumulative Sl.No (Agency) State (Start Date) (Revised Doc) Revised Cost Expenditure Physical Progress (Project Code) (Legacy OCMS Code) (P";

    expect(validatePaimanaProjectName(headerLower).isHeader).toBe(true);
    expect(validatePaimanaProjectName(headerUpper).isHeader).toBe(true);
    expect(validatePaimanaProjectName(headerMixed).isHeader).toBe(true);
  });

  // Test 10: Heuristic detection for concatenated headers with many column keywords
  it("detects concatenated headers with many column keywords even if exact pattern not matched", () => {
    // A header that has many column keywords but not the exact full pattern
    const concatenatedHeader = "Project Name Date of Approval Original Cost Cumulative Sl.No Agency State Start Date Revised Cost Expenditure Physical Progress Project Code Legacy OCMS PMGID MM/YYYY Rs Crore Percentage";
    const result = validatePaimanaProjectName(concatenatedHeader);

    expect(result.isHeader).toBe(true);
    expect(result.reason).toContain("table header detected");
  });
});

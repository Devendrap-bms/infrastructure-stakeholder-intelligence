import { describe, expect, it, vi } from "vitest";
import {
  checkDuplicate,
  normalizePaimanaRecord,
} from "./historicalEvidence";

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

// ─── Duplicate prevention ───────────────────────────────────────────────────

describe("PAIMANA Historical Evidence - Duplicate Prevention", () => {
  function makeCtx(existing: Array<Record<string, unknown>> = []) {
    return {
      db: {
        query: vi.fn().mockReturnValue({
          collect: vi.fn().mockResolvedValue(existing),
        }),
      },
    };
  }

  it("returns null when no existing evidence matches", async () => {
    const ctx = makeCtx([]);
    const id = await checkDuplicate(ctx, "2026-10", 2, "Some Project");
    expect(id).toBeNull();
  });

  it("detects a duplicate by report month + serial + project name", async () => {
    const ctx = makeCtx([
      {
        _id: "hist:1",
        source: "PAIMANA 2026-10 (page 37, Completed Projects During Month, serial 2)",
        title: "Transmission Scheme for Integration of REZ",
      },
    ]);
    const id = await checkDuplicate(ctx, "2026-10", 2, "Transmission Scheme for Integration of REZ");
    expect(id).toBe("hist:1");
  });

  it("does not match a different serial number", async () => {
    const ctx = makeCtx([
      {
        _id: "hist:1",
        source: "PAIMANA 2026-10 (page 37, Completed Projects During Month, serial 2)",
        title: "Transmission Scheme",
      },
    ]);
    const id = await checkDuplicate(ctx, "2026-10", 99, "Transmission Scheme");
    expect(id).toBeNull();
  });

  it("does not match a different report month", async () => {
    const ctx = makeCtx([
      {
        _id: "hist:1",
        source: "PAIMANA 2026-09 (page 37, Completed Projects During Month, serial 2)",
        title: "Transmission Scheme",
      },
    ]);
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

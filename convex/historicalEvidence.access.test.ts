import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { authComponent } from "./auth";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const roles = [
  "admin",
  "department_admin",
  "project_manager",
  "analyst",
  "citizen",
] as const;

const record = {
  report_name: "CONTROLLED_TEST_FIXTURE",
  report_month: "2030-01",
  pdf_page: 1,
  report_section: "Controlled Fixture Section",
  project_serial_number: 2,
  project_code: "TESTGRID",
  project_name: "Controlled transmission test project",
  state: "Test State",
  agency: "Controlled Test Agency",
  ministry: null,
  sector: "Transmission",
  approval_date: null,
  original_start_date: null,
  original_completion_date: "01/2030",
  revised_completion_date: null,
  original_cost_crore: null,
  revised_cost_crore: null,
  cumulative_expenditure_crore: null,
  physical_progress_percentage: null,
  extraction_status: "extracted",
  source_text: "Controlled fixture only; no external source text.",
};

describe("Historical evidence ingestion authorization", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(
    roles,
  )("%s role is enforced by the ingestion mutation", async (role) => {
    const t = convexTest(schema, modules);
    const authId = `auth-${role}`;
    await t.run(async (ctx) => {
      await ctx.db.insert("user", {
        authId,
        name: "Test User",
        email: `${role}@example.invalid`,
        role,
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
    });
    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: authId,
    } as never);

    const caller = t.withIdentity({ subject: authId });
    if (role === "admin") {
      await expect(
        caller.mutation(
          api.historicalEvidence.ingestPaimanaHistoricalEvidence,
          {
            records: [record],
          },
        ),
      ).resolves.toMatchObject({ created: 1, skipped: 0, errors: [] });
    } else {
      await expect(
        caller.mutation(
          api.historicalEvidence.ingestPaimanaHistoricalEvidence,
          {
            records: [record],
          },
        ),
      ).rejects.toThrow("Admin access required");
      await expect(
        t.run((ctx) => ctx.db.query("historical_evidence").collect()),
      ).resolves.toHaveLength(0);
    }
  });

  it("persists provenance and safely deduplicates normalized fixture records", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("user", {
        authId: "auth-admin",
        name: "Test Administrator",
        email: "admin@example.invalid",
        role: "admin",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
    });
    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: "auth-admin",
    } as never);
    const caller = t.withIdentity({ subject: "auth-admin" });

    const first = await caller.mutation(
      api.historicalEvidence.ingestPaimanaHistoricalEvidence,
      { records: [record] },
    );
    const duplicate = await caller.mutation(
      api.historicalEvidence.ingestPaimanaHistoricalEvidence,
      {
        records: [
          {
            ...record,
            project_name: "  CONTROLLED   TRANSMISSION TEST PROJECT ",
          },
        ],
      },
    );
    const persisted = await t.run((ctx) =>
      ctx.db.query("historical_evidence").collect(),
    );

    expect(first).toMatchObject({ created: 1, skipped: 0, errors: [] });
    expect(duplicate).toMatchObject({ created: 0, skipped: 1, errors: [] });
    expect(duplicate.evidenceIds).toEqual(first.evidenceIds);
    expect(persisted).toHaveLength(1);
    expect(persisted[0]).toMatchObject({
      title: record.project_name,
      source: "PAIMANA 2030-01 (page 1, Controlled Fixture Section, serial 2)",
      reportMonth: "2030-01",
      projectSerialNumber: 2,
      projectNameNormalized: "controlled transmission test project",
    });
    expect(persisted[0].content).toContain(
      "Source Text: Controlled fixture only; no external source text.",
    );
  });
});

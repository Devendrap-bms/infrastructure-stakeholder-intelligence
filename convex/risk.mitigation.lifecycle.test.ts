import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { authComponent } from "./auth";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const managerId = "risk-lifecycle-manager";
const analystId = "risk-lifecycle-analyst";

async function seedRiskLifecycle(t: ReturnType<typeof convexTest>) {
  const seeded = await t.run(async (ctx) => {
    const projectId = await ctx.db.insert("projects", {
      name: "Mitigation lifecycle project",
      description: "Test project",
      location: { lat: 1, lng: 1, address: "Test location" },
      startDate: 1,
      expectedEndDate: null,
      status: "planning",
      publicationStatus: "draft",
      createdAt: 1,
      updatedAt: 1,
      ownerId: managerId,
    });
    const riskId = await ctx.db.insert("risks", {
      projectId,
      title: "Test risk",
      description: "Risk for mitigation lifecycle tests",
      category: "social",
      likelihood: 3,
      impact: 3,
      exposure: 2,
      inherentRiskScore: 18,
      riskLevel: "low",
      status: "PENDING_REVIEW",
      auditTrail: [],
      createdBy: managerId,
      createdAt: 1,
      updatedAt: 1,
    });
    const mitigationTemplateId = await ctx.db.insert("mitigations", {
      projectId,
      category: "social",
      description: "Provide accessible project updates",
      standard: true,
    });
    const evidenceId = await ctx.db.insert("documents", {
      projectId,
      fileName: "implementation-evidence.pdf",
      documentType: "supporting_report",
      mimeType: "application/pdf",
      fileSize: 1,
      storageId: "test-storage-id",
      version: 1,
      provenance: "controlled test fixture",
      uploadStatus: "completed",
      processingStatus: "completed",
      processingAttempt: 1,
      entityExtractionStatus: "completed",
      verificationStatus: "unverified",
      uploadedBy: managerId,
      uploadedAt: 1,
      updatedAt: 1,
      downloadCount: 0,
      metadata: {},
    });

    await ctx.db.insert("project_members", {
      projectId,
      userId: managerId,
      role: "owner",
      joinedAt: 1,
    });

    await ctx.db.insert("user", {
      authId: managerId,
      name: "Test project manager",
      email: "risk-lifecycle@example.invalid",
      role: "project_manager",
      verificationStatus: "verified",
      isBlocked: false,
      registrationCompleted: true,
      createdAt: 1,
    });
    await ctx.db.insert("user", {
      authId: analystId,
      name: "Test mitigation analyst",
      email: "risk-analyst@example.invalid",
      role: "analyst",
      verificationStatus: "verified",
      isBlocked: false,
      registrationCompleted: true,
      createdAt: 1,
    });

    return {
      projectId,
      riskId,
      mitigationTemplateId,
      evidenceId,
      managerId,
      analystId,
    };
  });

  return {
    ...seeded,
    analystCaller: t.withIdentity({ subject: analystId }),
    managerCaller: t.withIdentity({ subject: managerId }),
  };
}

describe("Mitigation lifecycle production handlers against Convex test DB", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("persists proposal, approval, implementation, provisional verification, and unassessed residual risk", async () => {
    const t = convexTest(schema, modules);
    const {
      analystCaller,
      managerCaller,
      riskId,
      mitigationTemplateId,
      evidenceId,
      analystId,
      managerId,
    } = await seedRiskLifecycle(t);

    const authLookup = vi
      .spyOn(authComponent, "safeGetAuthUser")
      .mockImplementation(
        async () =>
          ({
            _id: analystId,
          }) as never,
      );

    const { candidateId } = await analystCaller.mutation(
      api.risk.createMitigationCandidate,
      { riskId, mitigationId: mitigationTemplateId },
    );
    const duplicate = await analystCaller.mutation(
      api.risk.createMitigationCandidate,
      { riskId, mitigationId: mitigationTemplateId },
    );
    expect(duplicate).toEqual({ candidateId, duplicate: true });
    expect((await t.run((ctx) => ctx.db.get(candidateId)))?.status).toBe(
      "proposed",
    );

    authLookup.mockImplementation(
      async () =>
        ({
          _id: managerId,
        }) as never,
    );
    await managerCaller.mutation(api.risk.approveMitigation, {
      mitigationId: candidateId,
    });
    expect((await t.run((ctx) => ctx.db.get(candidateId)))?.status).toBe(
      "approved",
    );

    await managerCaller.mutation(api.risk.implementMitigation, {
      mitigationId: candidateId,
      implementationEvidenceRef: evidenceId,
      implementationAssignedTo: managerId,
    });
    expect(await t.run((ctx) => ctx.db.get(candidateId))).toMatchObject({
      status: "implemented",
      implementationEvidenceRef: evidenceId,
      effectivenessLevel: "NOT_ASSESSED",
    });

    authLookup.mockImplementation(
      async () =>
        ({
          _id: analystId,
        }) as never,
    );
    await expect(
      analystCaller.mutation(api.risk.verifyMitigationEffectiveness, {
        mitigationId: candidateId,
        effectivenessPercent: 60,
        effectivenessEvidenceRef: evidenceId,
      }),
    ).resolves.toMatchObject({ effectivenessLevel: "PROVISIONAL" });
    expect(await t.run((ctx) => ctx.db.get(candidateId))).toMatchObject({
      effectivenessLevel: "PROVISIONAL",
      verifiedEffectivePercent: 60,
      effectivenessEvidenceRef: evidenceId,
    });

    await analystCaller.mutation(api.risk.assessResidualRisk, { riskId });
    expect(await t.run((ctx) => ctx.db.get(riskId))).toMatchObject({
      residualRiskAssessment: "NOT_ASSESSED",
    });
    expect(
      (await t.run((ctx) => ctx.db.get(riskId)))?.residualRiskScore,
    ).toBeUndefined();
    const assessments = await t.run((ctx) =>
      ctx.db.query("residual_risk_assessments").collect(),
    );
    expect(assessments).toHaveLength(1);
    expect(assessments[0]).toMatchObject({
      riskId,
      assessmentState: "NOT_ASSESSED",
      eligibleMitigationIds: [],
    });
  });

  it("persists rejection and prevents a rejected proposal from being implemented", async () => {
    const t = convexTest(schema, modules);
    const {
      analystCaller,
      managerCaller,
      riskId,
      mitigationTemplateId,
      evidenceId,
      analystId,
    } = await seedRiskLifecycle(t);
    const authLookup = vi
      .spyOn(authComponent, "safeGetAuthUser")
      .mockImplementation(
        async () =>
          ({
            _id: analystId,
          }) as never,
      );
    const { candidateId } = await analystCaller.mutation(
      api.risk.createMitigationCandidate,
      { riskId, mitigationId: mitigationTemplateId },
    );

    authLookup.mockImplementation(
      async () =>
        ({
          _id: "risk-lifecycle-manager",
        }) as never,
    );
    await managerCaller.mutation(api.risk.rejectMitigation, {
      mitigationId: candidateId,
      notes: "Rejected in lifecycle test",
    });
    expect((await t.run((ctx) => ctx.db.get(candidateId)))?.status).toBe(
      "rejected",
    );
    await expect(
      managerCaller.mutation(api.risk.implementMitigation, {
        mitigationId: candidateId,
        implementationEvidenceRef: evidenceId,
      }),
    ).rejects.toThrow("Can only implement an approved mitigation");
    expect((await t.run((ctx) => ctx.db.get(candidateId)))?.status).toBe(
      "rejected",
    );
  });

  it("enforces mitigation role separation and requires a rejection reason", async () => {
    const t = convexTest(schema, modules);
    const {
      analystCaller,
      managerCaller,
      riskId,
      mitigationTemplateId,
      analystId,
    } = await seedRiskLifecycle(t);

    await t.run(async (ctx) => {
      await ctx.db.insert("user", {
        authId: "risk-lifecycle-citizen",
        name: "Test citizen",
        email: "risk-citizen@example.invalid",
        role: "citizen",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
    });

    const authLookup = vi
      .spyOn(authComponent, "safeGetAuthUser")
      .mockResolvedValue({ _id: "risk-lifecycle-citizen" } as never);
    await expect(
      t
        .withIdentity({ subject: "risk-lifecycle-citizen" })
        .mutation(api.risk.createMitigationCandidate, {
          riskId,
          mitigationId: mitigationTemplateId,
        }),
    ).rejects.toThrow("Application role cannot perform");

    authLookup.mockResolvedValue({ _id: analystId } as never);
    const { candidateId } = await analystCaller.mutation(
      api.risk.createMitigationCandidate,
      { riskId, mitigationId: mitigationTemplateId },
    );

    await expect(
      analystCaller.mutation(api.risk.approveMitigation, {
        mitigationId: candidateId,
      }),
    ).rejects.toThrow("Application role cannot perform");

    authLookup.mockResolvedValue({
      _id: "risk-lifecycle-manager",
    } as never);
    await expect(
      managerCaller.mutation(api.risk.rejectMitigation, {
        mitigationId: candidateId,
        notes: " ",
      }),
    ).rejects.toThrow("Rejection reason is required");
  });
});

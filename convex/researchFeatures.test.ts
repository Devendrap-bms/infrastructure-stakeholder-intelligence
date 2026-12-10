import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { authComponent } from "./auth";
import { computeProjectPriorityPure } from "./prioritization_helpers";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

describe("Research feature production handlers against Convex test DB", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("preserves original predictions, records corrections, and exports only approved examples", async () => {
    const t = convexTest(schema, modules);
    const analystId = "research-analyst";
    const citizenId = "research-citizen";
    const otherAnalystId = "other-department-analyst";

    const { projectId, feedbackId } = await t.run(async (ctx) => {
      const departmentId = await ctx.db.insert("departments", {
        name: "Research Department",
        description: "Synthetic research department",
        code: "RESEARCH",
        createdAt: 1,
        updatedAt: 1,
        createdBy: analystId,
        isActive: true,
      });
      await ctx.db.insert("user", {
        authId: analystId,
        name: "Research Analyst",
        email: "research-analyst@example.invalid",
        role: "analyst",
        departmentId,
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      await ctx.db.insert("user", {
        authId: citizenId,
        name: "Synthetic Citizen",
        email: "research-citizen@example.invalid",
        role: "citizen",
        departmentId,
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      const otherDepartmentId = await ctx.db.insert("departments", {
        name: "Other Research Department",
        description: "Synthetic cross-department boundary",
        code: "OTHER-RESEARCH",
        createdAt: 1,
        updatedAt: 1,
        createdBy: otherAnalystId,
        isActive: true,
      });
      await ctx.db.insert("user", {
        authId: otherAnalystId,
        name: "Other Analyst",
        email: "other-analyst@example.invalid",
        role: "analyst",
        departmentId: otherDepartmentId,
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      const projectId = await ctx.db.insert("projects", {
        name: "Synthetic Road Project",
        description: "Clearly synthetic infrastructure project",
        location: {
          lat: 1,
          lng: 1,
          address: "Synthetic location",
        },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "published",
        createdAt: 1,
        updatedAt: 1,
        ownerId: "synthetic-owner",
        departmentId,
      });
      await ctx.db.insert("project_members", {
        projectId,
        userId: analystId,
        role: "editor",
        joinedAt: 1,
      });
      const feedbackId = await ctx.db.insert("citizen_feedback", {
        projectId,
        submissionKey: "synthetic-feedback-review",
        content:
          "The synthetic road construction is causing waterlogging near the fictional river.",
        language: "en",
        detectedLanguage: "en",
        detectedScript: "Latin",
        source: "web",
        submittedBy: citizenId,
        submittedAt: 1,
        processingStatus: "completed",
        classificationStatus: "completed",
        entitiesStatus: "completed",
        humanReviewStatus: "pending",
        reviewHistory: [],
        verificationStatus: "unverified",
        category: "technical",
        confidence: 0.57,
        entities: {
          locations: ["fictional river"],
          stakeholders: [],
          infrastructureTypes: ["road_highway", "water_supply"],
          dates: [],
        },
      });
      await ctx.db.insert("ml_classification_results", {
        feedbackId,
        category: "technical",
        confidence: 0.57,
        method: "keyword",
        isModelReady: false,
        entities: {
          locations: ["fictional river"],
          infrastructureTypes: ["road_highway", "water_supply"],
        },
        recordedAt: 1,
      });
      return { projectId, feedbackId, departmentId };
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: analystId,
    } as never);
    const analyst = t.withIdentity({ subject: analystId });

    const first = await analyst.mutation(
      api.citizen_feedback.submitHumanReview,
      {
        feedbackId,
        decision: "corrected",
        finalCategory: "environmental",
        finalEntities: {
          locations: ["fictional river"],
          stakeholders: ["fictional residents"],
          infrastructureTypes: ["road_highway", "water_supply"],
          dates: [],
        },
        reason: "Synthetic correction: drainage impact is the primary concern",
      },
    );
    expect(first.duplicate).toBe(false);

    const duplicate = await analyst.mutation(
      api.citizen_feedback.submitHumanReview,
      {
        feedbackId,
        decision: "accepted",
        reason: "Repeated submission",
      },
    );
    expect(duplicate.duplicate).toBe(true);

    const persisted = await t.run(async (ctx) => ({
      feedback: await ctx.db.get(feedbackId),
      review: await ctx.db
        .query("human_review_records")
        .withIndex("by_feedback", (q) => q.eq("feedbackId", feedbackId))
        .first(),
    }));
    expect(persisted.feedback).toMatchObject({
      category: "technical",
      confidence: 0.57,
      humanReviewStatus: "reviewed",
    });
    expect(persisted.review).toMatchObject({
      originalCategory: "technical",
      originalConfidence: 0.57,
      modelMethod: "keyword",
      finalCategory: "environmental",
      decision: "corrected",
      datasetEligible: false,
    });

    if (!first.reviewId) throw new Error("Human review ID missing");
    const approval = await analyst.mutation(
      api.citizen_feedback.approveHumanReviewedDatasetExample,
      {
        reviewId: first.reviewId,
        licenceStatus: "approved",
        consentStatus: "approved",
      },
    );
    expect(approval.duplicate).toBe(false);

    const exportResult = await analyst.mutation(
      api.citizen_feedback.exportApprovedDatasetExamples,
      {
        projectId,
        exportKey: "synthetic-export-one",
      },
    );
    expect(exportResult.duplicate).toBe(false);
    expect(exportResult.examples).toHaveLength(1);
    expect(exportResult.examples[0]).toMatchObject({
      feedbackId,
      finalCategory: "environmental",
      licenceStatus: "approved",
      consentStatus: "approved",
    });

    const analysis = await analyst.query(
      api.graph.getProjectStakeholderAnalysis,
      { projectId },
    );
    expect(analysis.project).toMatchObject({
      _id: projectId,
      name: "Synthetic Road Project",
    });
    expect(analysis.components).toEqual([]);
    expect(analysis.stakeholders).toEqual([]);
    expect(analysis.supportingFeedback).toHaveLength(1);
    expect(analysis.unverifiedAssumptions).toEqual([]);

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: citizenId,
    } as never);
    await expect(
      t
        .withIdentity({ subject: citizenId })
        .mutation(api.citizen_feedback.submitHumanReview, {
          feedbackId,
          decision: "accepted",
          reason: "Citizen must not review",
        }),
    ).rejects.toThrow("Analyst or admin role required");

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: otherAnalystId,
    } as never);
    await expect(
      t
        .withIdentity({ subject: otherAnalystId })
        .mutation(api.citizen_feedback.submitHumanReview, {
          feedbackId,
          decision: "accepted",
          reason: "Cross-department review",
        }),
    ).rejects.toThrow("Cross-department review is not allowed");
  });

  it("records mitigation measurements without inventing effectiveness or residual risk", async () => {
    const t = convexTest(schema, modules);
    const analystId = "measurement-analyst";
    const evidenceIdSeed = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        name: "Synthetic Measurement Project",
        description: "Clearly synthetic",
        location: { lat: 1, lng: 1, address: "Synthetic location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "draft",
        createdAt: 1,
        updatedAt: 1,
        ownerId: analystId,
      });
      await ctx.db.insert("user", {
        authId: analystId,
        name: "Measurement Analyst",
        email: "measurement-analyst@example.invalid",
        role: "analyst",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      const riskId = await ctx.db.insert("risks", {
        projectId,
        title: "Synthetic flood risk",
        description: "Synthetic test only",
        category: "environmental",
        likelihood: 3,
        impact: 3,
        exposure: 2,
        inherentRiskScore: 18,
        riskLevel: "low",
        status: "PENDING_REVIEW",
        auditTrail: [],
        createdBy: analystId,
        createdAt: 1,
        updatedAt: 1,
      });
      const mitigationId = await ctx.db.insert("risk_mitigations", {
        riskId,
        description: "Synthetic drainage maintenance",
        status: "implemented",
        existingMitigationRef: undefined,
        missingCoverage: false,
        recommendationReason: "Synthetic fixture",
        effectivenessLevel: "NOT_ASSESSED",
        createdBy: analystId,
        createdAt: 1,
        updatedAt: 1,
        reviewHistory: [],
        implementationEvidenceRef: undefined,
      });
      const evidenceId = await ctx.db.insert("documents", {
        projectId,
        fileName: "synthetic-measurement.pdf",
        documentType: "supporting_report",
        mimeType: "application/pdf",
        fileSize: 1,
        storageId: "synthetic-storage",
        version: 1,
        provenance: "Synthetic test fixture",
        uploadStatus: "completed",
        processingStatus: "completed",
        processingAttempt: 1,
        entityExtractionStatus: "completed",
        verificationStatus: "unverified",
        uploadedBy: analystId,
        uploadedAt: 1,
        updatedAt: 1,
        downloadCount: 0,
        metadata: {},
      });
      return { projectId, riskId, mitigationId, evidenceId };
    });
    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: analystId,
    } as never);
    const analyst = t.withIdentity({ subject: analystId });

    const incomplete = await analyst.mutation(
      api.risk.recordMitigationMeasurement,
      {
        riskId: evidenceIdSeed.riskId,
        mitigationId: evidenceIdSeed.mitigationId,
        metricName: "Weekly flooding incidents",
        metricDefinition: "Count of synthetic incidents",
        unit: "events/week",
        baselineValue: 4,
        baselineMeasuredAt: 100,
        measurementSource: "Synthetic baseline fixture",
        supportingEvidenceRef: evidenceIdSeed.evidenceId,
        measurementMethod: "Synthetic records review",
      },
    );
    expect(incomplete.effectivenessCalculated).toBe(false);
    expect(incomplete.residualRiskCalculated).toBe(false);

    const measurements = await analyst.query(
      api.risk.getMitigationMeasurements,
      { mitigationId: evidenceIdSeed.mitigationId },
    );
    expect(measurements).toHaveLength(1);

    await expect(
      analyst.mutation(api.risk.verifyMitigationMeasurement, {
        measurementId: measurements[0]._id,
        status: "verified",
        notes: "Synthetic verification",
      }),
    ).rejects.toThrow("require baseline and post measurements");

    const complete = await analyst.mutation(
      api.risk.recordMitigationMeasurement,
      {
        riskId: evidenceIdSeed.riskId,
        mitigationId: evidenceIdSeed.mitigationId,
        metricName: "Monthly flooding incidents",
        metricDefinition: "Count of synthetic incidents",
        unit: "events/month",
        baselineValue: 8,
        postValue: 3,
        baselineMeasuredAt: 100,
        postMeasuredAt: 200,
        measurementSource: "Synthetic complete fixture",
        supportingEvidenceRef: evidenceIdSeed.evidenceId,
        measurementMethod: "Synthetic before/after review",
      },
    );

    await analyst.mutation(api.risk.verifyMitigationMeasurement, {
      measurementId: complete.measurementId,
      status: "verified",
      notes: "Synthetic record complete",
    });

    await analyst.mutation(api.risk.correctMitigationMeasurement, {
      measurementId: complete.measurementId,
      postValue: 4,
      notes: "Corrected synthetic post-measurement",
    });

    const finalState = await t.run(async (ctx) => ({
      mitigation: await ctx.db.get(evidenceIdSeed.mitigationId),
      measurements: await ctx.db
        .query("mitigation_measurements")
        .withIndex("by_mitigation", (q) =>
          q.eq("mitigationId", evidenceIdSeed.mitigationId),
        )
        .collect(),
    }));
    expect(finalState.mitigation).toMatchObject({
      effectivenessLevel: "NOT_ASSESSED",
    });
    const completeRecord = finalState.measurements.find(
      (record) => record._id === complete.measurementId,
    );
    expect(completeRecord).toMatchObject({
      postValue: 4,
      verificationStatus: "pending",
    });
    expect(completeRecord?.reviewHistory.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(["recorded", "verified", "corrected"]),
    );
  });

  it("runs clearly labelled synthetic prioritization calibration scenarios", () => {
    const baseProject = {
      _id: "synthetic-project",
      name: "Synthetic Project",
      status: "planning",
      description: "Synthetic infrastructure project",
    };

    const highNeedHighRisk = computeProjectPriorityPure(
      {
        ...baseProject,
        status: "active",
        description: "Emergency critical flood safety project",
      },
      [
        {
          category: "environmental",
          confidence: 0.8,
          verificationStatus: "unverified",
        },
        {
          category: "social",
          confidence: 0.7,
          verificationStatus: "unverified",
        },
      ],
      [],
      [{ _id: "risk-1", riskLevel: "critical", status: "PENDING_REVIEW" }],
      [{ evidenceType: "CITIZEN_VOICE", verificationStatus: "unverified" }],
    );

    const lowNeedHighRisk = computeProjectPriorityPure(
      {
        ...baseProject,
        _id: "synthetic-low-need",
        name: "Synthetic Low Need",
        status: "planning",
        description: "Routine project",
      },
      [],
      [],
      [{ _id: "risk-2", riskLevel: "critical", status: "PENDING_REVIEW" }],
      [],
    );

    const highNeedLowRisk = computeProjectPriorityPure(
      {
        ...baseProject,
        _id: "synthetic-high-low-risk",
        name: "Synthetic High Need Low Risk",
        status: "active",
        description: "Emergency public safety project",
      },
      [
        {
          category: "social",
          confidence: 0.8,
          verificationStatus: "unverified",
        },
      ],
      [],
      [{ _id: "risk-3", riskLevel: "low", status: "PENDING_REVIEW" }],
      [],
    );

    expect(highNeedHighRisk.overallScore).toBeGreaterThanOrEqual(0);
    expect(highNeedHighRisk.overallScore).toBeLessThanOrEqual(100);
    expect(highNeedHighRisk.overallScore).toBeGreaterThan(
      lowNeedHighRisk.overallScore,
    );
    expect(highNeedLowRisk.overallScore).toBeGreaterThan(
      lowNeedHighRisk.overallScore,
    );
  });
});

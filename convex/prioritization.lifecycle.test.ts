import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { authComponent } from "./auth";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const authId = "priority-review-owner";

describe("Project prioritization review against the Convex test database", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("persists an explainable recommendation and appends official review history", async () => {
    const t = convexTest(schema, modules);
    const projectId = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        name: "Priority review project",
        description: "Controlled prioritization integration test",
        location: { lat: 1, lng: 1, address: "Test location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "draft",
        createdAt: 1,
        updatedAt: 1,
        ownerId: authId,
      });
      await ctx.db.insert("user", {
        authId,
        name: "Priority reviewer",
        email: "priority-reviewer@example.invalid",
        role: "project_manager",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      return projectId;
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: authId,
    } as never);
    const caller = t.withIdentity({ subject: authId });
    const recommendation = await caller.query(
      api.prioritization.getProjectPriority,
      { projectId },
    );

    expect(recommendation.overallScore).toBeGreaterThanOrEqual(0);
    expect(recommendation.overallScore).toBeLessThanOrEqual(100);
    expect(recommendation.recommendation).toBeTruthy();
    expect(recommendation.explanation).toBeTruthy();
    expect(recommendation.components).toBeDefined();

    const reviewed = await caller.mutation(
      api.prioritization.reviewProjectPriority,
      {
        projectId,
        reviewStatus: "reviewed",
        overrideScore: 72,
        overrideRecommendation: "Elevated for official review",
        notes: "Controlled test review rationale",
      },
    );
    expect(reviewed.success).toBe(true);

    const finalized = await caller.mutation(
      api.prioritization.reviewProjectPriority,
      {
        projectId,
        reviewStatus: "finalized",
        overrideScore: 80,
        overrideRecommendation: "Final reviewed priority",
        notes: "Controlled final-review rationale",
      },
    );
    expect(finalized.success).toBe(true);

    await expect(
      caller.mutation(api.prioritization.reviewProjectPriority, {
        projectId,
        reviewStatus: "finalized",
        overrideScore: 80,
        overrideRecommendation: "Final reviewed priority",
        notes: "Controlled final-review rationale",
      }),
    ).resolves.toMatchObject({ success: true, duplicate: true });

    await expect(
      caller.mutation(api.prioritization.reviewProjectPriority, {
        projectId,
        reviewStatus: "reviewed",
        notes: "Invalid backward transition",
      }),
    ).rejects.toThrow("Cannot change a finalized prioritization review");

    const persisted = await caller.query(
      api.prioritization.getProjectPriorityReviews,
      { projectId },
    );
    expect(persisted.reviews).toHaveLength(1);
    expect(persisted.reviews[0]).toMatchObject({
      projectId,
      originalScore: recommendation.overallScore,
      originalRecommendation: recommendation.recommendation,
      originalExplanation: recommendation.explanation,
      reviewStatus: "finalized",
      overrideScore: 80,
      overrideRecommendation: "Final reviewed priority",
      reviewedBy: authId,
      methodologyVersion: "1.0",
    });
    expect(persisted.reviews[0].originalWeights).toEqual({
      citizenDemand: 0.25,
      urgencyPublicNeed: 0.2,
      riskIntelligence: 0.2,
      feasibility: 0.2,
      evidenceCompleteness: 0.15,
    });
    expect(persisted.reviews[0].reviewHistory).toHaveLength(2);
    expect(
      persisted.reviews[0].reviewHistory.map((entry) => entry.action),
    ).toEqual(["reviewed", "finalized"]);
  });
});

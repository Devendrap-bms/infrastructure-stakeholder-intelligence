import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { authComponent } from "./auth";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const authId = "feedback-pipeline-owner";
const serviceKey = "controlled-ml-service-key";

function mlResponse(url: string): Response {
  if (url.endsWith("/detect-language")) {
    return new Response(
      JSON.stringify({
        language: "en",
        confidence: 0.95,
        script: "Latin",
      }),
      { status: 200 },
    );
  }
  if (url.endsWith("/classify")) {
    return new Response(
      JSON.stringify({
        results: [
          {
            category: "technical",
            confidence: 0.8,
            method: "keyword",
            isModelReady: false,
          },
        ],
      }),
      { status: 200 },
    );
  }

  return new Response(
    JSON.stringify({
      results: [
        {
          locations: ["River"],
          stakeholders: [],
          infrastructureTypes: ["road"],
          dates: [],
        },
      ],
    }),
    { status: 200 },
  );
}

describe("Feedback-to-risk workflow against the Convex test database", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("recovers a failed classification and persists graph, evidence, and one deduplicated risk", async () => {
    vi.useFakeTimers();
    vi.stubEnv("ML_SERVICE_URL", "http://controlled-ml-service.invalid");
    vi.stubEnv("ML_SERVICE_API_KEY", serviceKey);

    const t = convexTest(schema, modules);
    const { projectId, feedbackId } = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        name: "Feedback workflow project",
        description: "Controlled integration-test project",
        location: { lat: 1, lng: 1, address: "Test location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "published",
        createdAt: 1,
        updatedAt: 1,
        ownerId: authId,
      });
      await ctx.db.insert("user", {
        authId,
        name: "Feedback workflow owner",
        email: "feedback-owner@example.invalid",
        role: "project_manager",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      const feedbackId = await ctx.db.insert("citizen_feedback", {
        projectId,
        content: "Residents report a road concern near the River.",
        language: "en",
        source: "web",
        submittedAt: 1,
        processingStatus: "pending",
        classificationStatus: "pending",
        entitiesStatus: "pending",
        humanReviewStatus: "pending",
        reviewHistory: [],
        verificationStatus: "unverified",
      });
      return { projectId, feedbackId };
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: authId,
    } as never);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("controlled ML outage")),
    );
    expect(
      await t.query(internal.citizen_feedback.getPendingFeedback, {}),
    ).toHaveLength(1);

    await expect(
      t.action(internal.citizen_feedback.classifyPendingFeedback, {}),
    ).resolves.toEqual({ processed: 0, failed: 1, total: 1 });
    const failedFeedback = await t.run((ctx) => ctx.db.get(feedbackId));
    expect(failedFeedback).toMatchObject({
      classificationStatus: "failed",
      processingStatus: "failed",
    });

    await t
      .withIdentity({ subject: authId })
      .mutation(api.citizen_feedback.retryClassification, { feedbackId });
    const resetFeedback = await t.run((ctx) => ctx.db.get(feedbackId));
    expect(resetFeedback).toMatchObject({
      classificationStatus: "pending",
      processingStatus: "pending",
    });

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementation((input: RequestInfo | URL) =>
          Promise.resolve(mlResponse(String(input))),
        ),
    );
    await expect(
      t.action(internal.citizen_feedback.classifyPendingFeedback, {}),
    ).resolves.toEqual({ processed: 1, failed: 0, total: 1 });
    const duplicateFetch = vi.fn();
    vi.stubGlobal("fetch", duplicateFetch);
    await expect(
      t.action(internal.citizen_feedback.classifyFeedback, { feedbackId }),
    ).resolves.toMatchObject({ status: "duplicate", feedbackId });
    expect(duplicateFetch).not.toHaveBeenCalled();
    await t.finishAllScheduledFunctions(() => vi.runAllTimers());

    const firstState = await t.run(async (ctx) => ({
      feedback: await ctx.db.get(feedbackId),
      classifications: await ctx.db
        .query("ml_classification_results")
        .withIndex("by_feedback_id", (q) => q.eq("feedbackId", feedbackId))
        .collect(),
      entities: await ctx.db
        .query("graph_entities")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      relationships: await ctx.db
        .query("graph_relationships")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      risks: await ctx.db
        .query("risks")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      evidence: await ctx.db.query("evidence_items").collect(),
    }));

    expect(firstState.feedback).toMatchObject({
      category: "technical",
      classificationStatus: "completed",
      processingStatus: "completed",
      entitiesStatus: "completed",
      verificationStatus: "unverified",
    });
    expect(firstState.classifications).toHaveLength(1);
    expect(firstState.classifications[0]).toMatchObject({
      method: "keyword",
      isModelReady: false,
      entities: {
        locations: ["River"],
        infrastructureTypes: ["road"],
      },
    });
    expect(firstState.entities.map((entity) => entity.name)).toEqual(
      expect.arrayContaining(["River", "road"]),
    );
    expect(firstState.relationships).toHaveLength(2);
    expect(
      firstState.relationships.every(
        (relationship) =>
          relationship.evidenceRef === feedbackId &&
          relationship.evidenceType === "reported_concern" &&
          relationship.sourcePassage ===
            "Residents report a road concern near the River.",
      ),
    ).toBe(true);
    expect(firstState.risks.length).toBeGreaterThan(0);
    expect(
      firstState.risks.every(
        (risk) =>
          risk.riskLevel === "INSUFFICIENT_DATA" &&
          risk.inherentRiskScore === null &&
          risk.status === "PENDING_REVIEW",
      ),
    ).toBe(true);
    expect(firstState.evidence.length).toBeGreaterThan(0);
    expect(
      firstState.evidence.every(
        (item) =>
          item.evidenceType === "CITIZEN_VOICE" &&
          item.evidenceRef === feedbackId &&
          item.verificationStatus === "unverified",
      ),
    ).toBe(true);

    await t.mutation(
      internal.citizen_feedback.populateKnowledgeGraphFromFeedback,
      {
        projectId,
      },
    );
    await t.finishAllScheduledFunctions(() => vi.runAllTimers());

    const secondState = await t.run(async (ctx) => ({
      classifications: await ctx.db
        .query("ml_classification_results")
        .withIndex("by_feedback_id", (q) => q.eq("feedbackId", feedbackId))
        .collect(),
      entities: await ctx.db
        .query("graph_entities")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      relationships: await ctx.db
        .query("graph_relationships")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      risks: await ctx.db
        .query("risks")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      evidence: await ctx.db.query("evidence_items").collect(),
    }));

    expect(secondState.classifications).toHaveLength(1);
    expect(secondState.entities).toHaveLength(firstState.entities.length);
    expect(secondState.relationships).toHaveLength(
      firstState.relationships.length,
    );
    expect(secondState.risks).toHaveLength(firstState.risks.length);
    expect(secondState.evidence).toHaveLength(firstState.evidence.length);
  });

  it("persists public feedback in all five language variants and rejects draft projects", async () => {
    const t = convexTest(schema, modules);
    const { publishedId, draftId } = await t.run(async (ctx) => {
      const publishedId = await ctx.db.insert("projects", {
        name: "Published feedback project",
        description: "Published project for citizen feedback",
        location: { lat: 1, lng: 1, address: "Public location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "published",
        createdAt: 1,
        updatedAt: 1,
        ownerId: "published-owner",
      });
      const draftId = await ctx.db.insert("projects", {
        name: "Draft feedback project",
        description: "Draft project must remain private",
        location: { lat: 1, lng: 1, address: "Private location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "draft",
        createdAt: 1,
        updatedAt: 1,
        ownerId: "draft-owner",
      });
      return { publishedId, draftId };
    });

    const languages = ["en", "te", "te-Latn", "kn", "kn-Latn"] as const;
    for (const language of languages) {
      const result = await t.mutation(
        api.citizen_feedback.submitPublicFeedback,
        {
          projectId: publishedId,
          content: `Feedback variant ${language}`,
          language,
          source: "web",
        },
      );
      expect(result.feedbackId).toBeTruthy();
    }

    const duplicateSubmission = await t.mutation(
      api.citizen_feedback.submitPublicFeedback,
      {
        projectId: publishedId,
        content: "Duplicate protected feedback",
        language: "en",
        source: "api",
        submissionKey: "controlled-public-submission-key",
      },
    );
    const repeatedSubmission = await t.mutation(
      api.citizen_feedback.submitPublicFeedback,
      {
        projectId: publishedId,
        content: "Duplicate protected feedback",
        language: "en",
        source: "api",
        submissionKey: "controlled-public-submission-key",
      },
    );
    expect(repeatedSubmission).toEqual({
      feedbackId: duplicateSubmission.feedbackId,
      duplicate: true,
    });

    await expect(
      t.mutation(api.citizen_feedback.submitPublicFeedback, {
        projectId: draftId,
        content: "Draft feedback must be rejected",
        language: "en",
        source: "web",
      }),
    ).rejects.toThrow("Feedback can only be submitted on published projects");

    const persisted = await t.run(async (ctx) => {
      const publishedFeedback = await ctx.db
        .query("citizen_feedback")
        .withIndex("by_project", (q) => q.eq("projectId", publishedId))
        .collect();
      const draftFeedback = await ctx.db
        .query("citizen_feedback")
        .withIndex("by_project", (q) => q.eq("projectId", draftId))
        .collect();
      return { publishedFeedback, draftFeedback };
    });

    expect(persisted.publishedFeedback).toHaveLength(6);
    expect(persisted.draftFeedback).toHaveLength(0);
    expect(
      new Set(persisted.publishedFeedback.map((item) => item.language)),
    ).toEqual(new Set(languages));
    expect(
      persisted.publishedFeedback.every(
        (item) =>
          item.verificationStatus === "unverified" &&
          item.processingStatus === "pending" &&
          item.classificationStatus === "pending",
      ),
    ).toBe(true);
  });

  it("sets authenticated submittedBy provenance and exposes only own status/history", async () => {
    const t = convexTest(schema, modules);
    const { projectId, citizenId, otherCitizenId } = await t.run(
      async (ctx) => {
        const citizenId = "own-feedback-citizen";
        const otherCitizenId = "other-feedback-citizen";
        const projectId = await ctx.db.insert("projects", {
          name: "Citizen-owned feedback project",
          description: "Authenticated feedback provenance test",
          location: { lat: 1, lng: 1, address: "Test location" },
          startDate: 1,
          expectedEndDate: null,
          status: "planning",
          publicationStatus: "published",
          createdAt: 1,
          updatedAt: 1,
          ownerId: citizenId,
        });
        await ctx.db.insert("project_members", {
          projectId,
          userId: otherCitizenId,
          role: "viewer",
          joinedAt: 1,
        });
        await ctx.db.insert("user", {
          authId: citizenId,
          name: "Own feedback citizen",
          email: "own-feedback@example.invalid",
          role: "citizen",
          verificationStatus: "verified",
          isBlocked: false,
          registrationCompleted: true,
          createdAt: 1,
        });
        await ctx.db.insert("user", {
          authId: otherCitizenId,
          name: "Other feedback citizen",
          email: "other-feedback@example.invalid",
          role: "citizen",
          verificationStatus: "verified",
          isBlocked: false,
          registrationCompleted: true,
          createdAt: 1,
        });
        return { projectId, citizenId, otherCitizenId };
      },
    );

    const citizenLookup = vi
      .spyOn(authComponent, "safeGetAuthUser")
      .mockResolvedValue({ _id: citizenId } as never);
    const citizenCaller = t.withIdentity({ subject: citizenId });
    const submitted = await citizenCaller.mutation(
      api.citizen_feedback.submitFeedback,
      {
        projectId,
        content: "The drainage near my road is blocked.",
        language: "en",
        source: "web",
      },
    );

    const feedback = await t.run((ctx) => ctx.db.get(submitted.feedbackId));
    expect(feedback).toMatchObject({
      submittedBy: citizenId,
      verificationStatus: "unverified",
      processingStatus: "pending",
    });

    const ownStatus = await citizenCaller.query(
      api.citizen_feedback.getMyFeedbackStatus,
      { feedbackId: submitted.feedbackId },
    );
    expect(ownStatus).toMatchObject({
      _id: submitted.feedbackId,
      projectId,
      processingStatus: "pending",
      classificationStatus: "pending",
    });
    const ownHistory = await citizenCaller.query(
      api.citizen_feedback.listMyFeedback,
      { projectId, limit: 10 },
    );
    expect(ownHistory).toHaveLength(1);

    citizenLookup.mockResolvedValue({ _id: otherCitizenId } as never);
    await expect(
      t
        .withIdentity({ subject: otherCitizenId })
        .query(api.citizen_feedback.getMyFeedbackStatus, {
          feedbackId: submitted.feedbackId,
        }),
    ).rejects.toThrow("belongs to another citizen");
  });

  it("persists unclassified feedback explicitly and does not invent a risk", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema, modules);
    const { projectId, feedbackId } = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        name: "Unclassified feedback project",
        description: "Controlled unclassified workflow",
        location: { lat: 1, lng: 1, address: "Test location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "published",
        createdAt: 1,
        updatedAt: 1,
        ownerId: authId,
      });
      const feedbackId = await ctx.db.insert("citizen_feedback", {
        projectId,
        content: "A general statement that has no extractable concern",
        language: "en",
        detectedLanguage: "en",
        detectedScript: "Latin",
        source: "web",
        submittedAt: 1,
        processingStatus: "pending",
        classificationStatus: "pending",
        entitiesStatus: "pending",
        humanReviewStatus: "pending",
        reviewHistory: [],
        verificationStatus: "unverified",
      });
      return { projectId, feedbackId };
    });

    await t.mutation(internal.ml_service.writeClassificationResults, {
      feedbackId,
      category: "unclassified",
      confidence: 0.3,
      method: "keyword",
      isModelReady: false,
      entities: {
        locations: [],
        stakeholders: [],
        infrastructureTypes: [],
        dates: [],
      },
    });
    await t.finishAllScheduledFunctions(() => vi.runAllTimers());

    const state = await t.run(async (ctx) => ({
      feedback: await ctx.db.get(feedbackId),
      classifications: await ctx.db
        .query("ml_classification_results")
        .withIndex("by_feedback_id", (q) => q.eq("feedbackId", feedbackId))
        .collect(),
      risks: await ctx.db
        .query("risks")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
    }));

    expect(state.feedback).toMatchObject({
      category: "unclassified",
      confidence: 0.3,
      detectedLanguage: "en",
      detectedScript: "Latin",
      classificationStatus: "completed",
      processingStatus: "completed",
    });
    expect(state.classifications).toHaveLength(1);
    expect(state.classifications[0]).toMatchObject({
      category: "unclassified",
      method: "keyword",
      isModelReady: false,
    });
    expect(state.risks).toHaveLength(0);
  });
});

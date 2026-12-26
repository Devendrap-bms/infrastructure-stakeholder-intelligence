import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { authComponent } from "./auth";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const authId = "graph-traceability-owner";

describe("Project graph evidence traceability handler", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("retrieves document provenance from a persisted relationship using opaque Convex IDs", async () => {
    const t = convexTest(schema, modules);
    const { projectId } = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        name: "Graph traceability project",
        description: "Test project",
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
        name: "Test project manager",
        email: "graph-traceability@example.invalid",
        role: "project_manager",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      const entityId = await ctx.db.insert("graph_entities", {
        projectId,
        entityType: "activity",
        name: "Construction activity",
        createdAt: 1,
        createdBy: authId,
      });
      const evidenceId = await ctx.db.insert("documents", {
        projectId,
        fileName: "project-evidence.pdf",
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
        uploadedBy: authId,
        uploadedAt: 1,
        updatedAt: 1,
        downloadCount: 0,
        metadata: {},
      });
      await ctx.db.insert("graph_relationships", {
        projectId,
        sourceType: "entity",
        sourceId: entityId,
        targetType: "project",
        targetId: projectId,
        relationshipType: "SUPPORTED_BY",
        evidenceRef: evidenceId,
        sourcePassage: "Controlled test passage",
        evidenceType: "verified_fact",
        confidence: 0.9,
        createdBy: authId,
        createdAt: 1,
      });
      return { projectId };
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: authId,
    } as never);

    const result = await t
      .withIdentity({ subject: authId })
      .query(api.graph.getProjectEvidenceTraceability, { projectId });

    expect(result.summary.DOCUMENTED).toBe(1);
    expect(result.evidenceTraceability.DOCUMENTED[0]).toMatchObject({
      relationshipType: "SUPPORTED_BY",
      evidence: {
        fileName: "project-evidence.pdf",
        documentType: "supporting_report",
      },
      sourcePassage: "Controlled test passage",
      evidenceType: "verified_fact",
      confidence: 0.9,
    });
  });
});

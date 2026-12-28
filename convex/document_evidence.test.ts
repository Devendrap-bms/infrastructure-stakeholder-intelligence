import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import { authComponent } from "./auth";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const ownerAuthId = "document-evidence-owner";

async function setupProjectAndDocument(t: any) {
  const { projectId, documentId } = await t.run(async (ctx: any) => {
    const projectId = await ctx.db.insert("projects", {
      name: "Document evidence project",
      description: "Test project",
      location: { lat: 1, lng: 1, address: "Test location" },
      startDate: 1,
      expectedEndDate: null,
      status: "planning",
      publicationStatus: "published",
      createdAt: 1,
      updatedAt: 1,
      ownerId: ownerAuthId,
    });
    const documentId = await ctx.db.insert("documents", {
      projectId,
      fileName: "infrastructure-report.pdf",
      documentType: "DPR",
      mimeType: "application/pdf",
      fileSize: 1024,
      storageId: "test-storage-id",
      version: 1,
      provenance: "controlled test fixture",
      uploadStatus: "completed",
      processingStatus: "completed",
      processingAttempt: 1,
      entityExtractionStatus: "completed",
      verificationStatus: "unverified",
      uploadedBy: ownerAuthId,
      uploadedAt: 1,
      updatedAt: 1,
      downloadCount: 0,
      metadata: {},
    });
    await ctx.db.insert("user", {
      authId: ownerAuthId,
      name: "Owner",
      email: "owner@example.invalid",
      role: "project_manager",
      verificationStatus: "verified",
      isBlocked: false,
      registrationCompleted: true,
      createdAt: 1,
    });
    await ctx.db.insert("document_texts", {
      documentId,
      projectId,
      documentVersion: 1,
      processingAttempt: 1,
      chunkIndex: 0,
      text: "The project site is near Ward 5 in Bengaluru.",
      extractionMethod: "pdf_extract",
      extractedAt: Date.now(),
    });
    await ctx.db.insert("document_texts", {
      documentId,
      projectId,
      documentVersion: 1,
      processingAttempt: 1,
      chunkIndex: 1,
      text: "Environmental clearance was obtained in 2024.",
      extractionMethod: "pdf_extract",
      extractedAt: Date.now(),
    });
    return { projectId, documentId };
  });

  vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
    _id: ownerAuthId,
  } as never);

  return { projectId, documentId };
}

function createRisk(t: any, projectId: string) {
  return t.run(async (ctx: any) => {
    return await ctx.db.insert("risks", {
      projectId,
      title: "Test risk",
      description: "Risk description",
      category: "environmental",
      inherentRiskScore: null,
      riskLevel: "INSUFFICIENT_DATA",
      status: "PENDING_REVIEW",
      auditTrail: [
        { action: "identified", performedBy: ownerAuthId, performedAt: 1 },
      ],
      createdBy: ownerAuthId,
      createdAt: 1,
      updatedAt: 1,
    });
  });
}

describe("createEvidenceFromDocument", () => {
  it("creates passage-level DOCUMENTED evidence from a processed document", async () => {
    const t = convexTest(schema, modules);
    const { projectId, documentId } = await setupProjectAndDocument(t);
    const riskId = await createRisk(t, projectId);

    const created = await t.mutation(
      internal.document_kb_integration.createEvidenceFromDocument,
      { documentId, riskId },
    );

    expect(created.success).toBe(true);
    expect(created.evidenceCreated).toBeGreaterThan(0);
    expect(created.projectId).toBe(projectId);
    expect(created.documentName).toBe("infrastructure-report.pdf");

    const evidenceItems = await t.run(async (ctx) => {
      return await ctx.db
        .query("evidence_items")
        .withIndex("by_risk", (q: any) => q.eq("riskId", riskId))
        .collect();
    });

    expect(evidenceItems.some((e: any) => e.evidenceType === "DOCUMENTED")).toBe(true);
    expect(evidenceItems.some((e: any) => e.sourceEvidenceType === "verified_fact")).toBe(true);
    expect(evidenceItems.every((e: any) => e.verificationStatus === "unverified")).toBe(true);
    expect(evidenceItems.every((e: any) => e.evidenceStrength === "unverified")).toBe(true);
    expect(evidenceItems.length).toBeGreaterThan(0);
  });

  it("prevents duplicate evidence creation across retries", async () => {
    const t = convexTest(schema, modules);
    const { projectId, documentId } = await setupProjectAndDocument(t);
    const riskId = await createRisk(t, projectId);

    const first = await t.mutation(
      internal.document_kb_integration.createEvidenceFromDocument,
      { documentId, riskId },
    );
    expect(first.success).toBe(true);
    expect(first.evidenceCreated).toBe(2);

    const second = await t.mutation(
      internal.document_kb_integration.createEvidenceFromDocument,
      { documentId, riskId },
    );
    expect(second.success).toBe(true);
    expect(second.evidenceCreated).toBe(0);
    expect(second.evidenceSkipped).toBe(2);

    const evidenceCount = await t.run(async (ctx) => {
      const items = await ctx.db.query("evidence_items").collect();
      return items.filter((e: any) => e.evidenceRef === documentId).length;
    });
    expect(evidenceCount).toBe(2);
  });

  it("throws on non-completed document", async () => {
    const t = convexTest(schema, modules);
    const { documentId } = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        name: "Pending document project",
        description: "Test project",
        location: { lat: 1, lng: 1, address: "Test location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "published",
        createdAt: 1,
        updatedAt: 1,
        ownerId: ownerAuthId,
      });
      const documentId = await ctx.db.insert("documents", {
        projectId,
        fileName: "pending-doc.pdf",
        documentType: "DPR",
        mimeType: "application/pdf",
        fileSize: 1024,
        storageId: "test-storage-id",
        version: 1,
        provenance: "controlled test fixture",
        uploadStatus: "completed",
        processingStatus: "pending",
        processingAttempt: 1,
        entityExtractionStatus: "pending",
        verificationStatus: "unverified",
        uploadedBy: ownerAuthId,
        uploadedAt: 1,
        updatedAt: 1,
        downloadCount: 0,
        metadata: {},
      });
      await ctx.db.insert("user", {
        authId: ownerAuthId,
        name: "Owner",
        email: "owner@example.invalid",
        role: "project_manager",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      await ctx.db.insert("document_texts", {
        documentId,
        projectId,
        documentVersion: 1,
        processingAttempt: 1,
        chunkIndex: 0,
        text: "Some text content here.",
        extractionMethod: "pdf_extract",
        extractedAt: Date.now(),
      });
      return { documentId };
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: ownerAuthId,
    } as never);

    await expect(
      t.mutation(internal.document_kb_integration.createEvidenceFromDocument, {
        documentId,
      }),
    ).rejects.toThrow("Document must be fully processed before creating evidence");
  });

  it("rejects stale processing attempt", async () => {
    const t = convexTest(schema, modules);
    const { projectId, documentId } = await setupProjectAndDocument(t);

    // Change the document's attempt to 2 so attempt 1 is stale
    await t.run(async (ctx) => {
      await ctx.db.patch(documentId, { processingAttempt: 2 });
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: ownerAuthId,
    } as never);

    await expect(
      t.mutation(internal.document_kb_integration.createEvidenceFromDocument, {
        documentId,
        processingAttempt: 1,
      }),
    ).rejects.toThrow("Stale processing attempt");
  });
});

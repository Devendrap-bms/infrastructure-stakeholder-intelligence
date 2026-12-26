import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { authComponent } from "./auth";
import { arrayBufferToBase64 } from "./document_processing_worker";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const ownerAuthId = "document-worker-owner";
const analystAuthId = "document-worker-analyst";
const extractedText =
  "Residents report road construction in Bengaluru, affecting the community.";

describe("Document worker handlers against the Convex test database", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("retrieves storage metadata, claims, upserts chunks, and persists graph evidence", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema, modules);
    const { projectId, documentId, storageId } = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        name: "Document worker project",
        description: "Controlled document-worker integration test",
        location: { lat: 1, lng: 1, address: "Test location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "published",
        createdAt: 1,
        updatedAt: 1,
        ownerId: ownerAuthId,
      });
      await ctx.db.insert("user", {
        authId: ownerAuthId,
        name: "Document worker owner",
        email: "document-owner@example.invalid",
        role: "project_manager",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      await ctx.db.insert("user", {
        authId: analystAuthId,
        name: "Document worker analyst",
        email: "document-analyst@example.invalid",
        role: "analyst",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      const storageId = await ctx.storage.store(
        new Blob(["source file placeholder"], { type: "text/plain" }),
      );
      const documentId = await ctx.db.insert("documents", {
        projectId,
        fileName: "controlled-document.txt",
        documentType: "supporting_report",
        mimeType: "text/plain",
        fileSize: 23,
        storageId: storageId.toString(),
        version: 1,
        provenance: "controlled test fixture",
        uploadStatus: "completed",
        processingStatus: "pending",
        processingAttempt: 0,
        entityExtractionStatus: "pending",
        verificationStatus: "unverified",
        uploadedBy: ownerAuthId,
        uploadedAt: 1,
        updatedAt: 1,
        downloadCount: 0,
        metadata: {},
      });
      return { projectId, documentId, storageId };
    });

    const authSpy = vi
      .spyOn(authComponent, "safeGetAuthUser")
      .mockResolvedValue({ _id: ownerAuthId } as never);
    const owner = t.withIdentity({ subject: ownerAuthId });

    const storedContents = await t.run(async (ctx) => {
      const file = await ctx.storage.get(storageId);
      return file?.text();
    });
    expect(await storedContents).toBe("source file placeholder");

    const pending = await owner.query(api.documents.getNextPendingDocument, {
      projectId,
    });
    expect(pending?._id).toBe(documentId);

    const download = await owner.query(api.documents.getDownloadUrl, {
      documentId,
    });
    expect(download.downloadUrl).toContain("/api/storage/");
    expect(download.document.storageId).toBeTruthy();
    const initialStatus = await owner.query(
      api.documents.getDocumentProcessingStatus,
      { documentId },
    );
    expect(initialStatus).toMatchObject({
      documentId,
      fileName: "controlled-document.txt",
      projectId,
      documentType: "supporting_report",
      processingStatus: "pending",
      entityExtractionStatus: "pending",
      lastProcessingAttempt: 0,
      evidenceStatus: "pending",
      retryEligible: false,
      verificationStatus: "unverified",
    });

    const firstClaim = await owner.mutation(
      api.documents.claimDocumentForProcessing,
      { documentId },
    );
    expect(firstClaim.processingAttempt).toBe(1);
    await t.run((ctx) =>
      ctx.db.patch(documentId, { processingLeaseExpiresAt: 0 }),
    );
    await expect(
      owner.query(api.documents.getAbandonedDocuments, {
        projectId,
        timeoutMinutes: 1,
      }),
    ).resolves.toHaveLength(1);
    const recoveredClaim = await owner.mutation(
      api.documents.claimDocumentForProcessing,
      { documentId },
    );
    expect(recoveredClaim.processingAttempt).toBe(2);
    await expect(
      owner.mutation(api.documents.claimDocumentForProcessing, { documentId }),
    ).rejects.toThrow("Document not available for processing");

    await owner.mutation(api.documents.setDocumentTotalChunks, {
      documentId,
      totalChunks: 1,
    });

    authSpy.mockResolvedValue({ _id: analystAuthId } as never);
    await expect(
      t
        .withIdentity({ subject: analystAuthId })
        .mutation(api.documents.storeDocumentTextChunk, {
          documentId,
          chunkIndex: 0,
          text: extractedText,
          extractionMethod: "txt_parse",
          processingAttempt: 2,
        }),
    ).rejects.toThrow("Project manager access required");
    authSpy.mockResolvedValue({ _id: ownerAuthId } as never);

    const firstChunk = await owner.mutation(
      api.documents.storeDocumentTextChunk,
      {
        documentId,
        chunkIndex: 0,
        text: "Superseded chunk",
        extractionMethod: "txt_parse",
        processingAttempt: 2,
      },
    );
    const retriedChunk = await owner.mutation(
      api.documents.storeDocumentTextChunk,
      {
        documentId,
        chunkIndex: 0,
        text: extractedText,
        extractionMethod: "txt_parse",
        processingAttempt: 2,
      },
    );
    expect(firstChunk.updated).toBe(false);
    expect(retriedChunk.updated).toBe(true);

    await expect(
      owner.mutation(api.documents.storeDocumentTextChunk, {
        documentId,
        chunkIndex: 0,
        text: "Stale worker write",
        extractionMethod: "txt_parse",
        processingAttempt: 1,
      }),
    ).rejects.toThrow("Stale processing attempt");

    await owner.mutation(api.documents.markDocumentProcessingCompleted, {
      documentId,
      processingAttempt: 2,
    });
    await t.finishAllScheduledFunctions(() => vi.runAllTimers());

    const persisted = await t.run(async (ctx) => ({
      document: await ctx.db.get(documentId),
      chunks: await ctx.db
        .query("document_texts")
        .withIndex("by_document_version", (q) =>
          q
            .eq("documentId", documentId)
            .eq("documentVersion", 1)
            .eq("processingAttempt", 2),
        )
        .collect(),
      entities: await ctx.db
        .query("graph_entities")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect(),
      relationships: await ctx.db
        .query("graph_relationships")
        .withIndex("by_evidence", (q) => q.eq("evidenceRef", documentId))
        .collect(),
    }));

    expect(persisted.document).toMatchObject({
      processingStatus: "completed",
      entityExtractionStatus: "completed",
    });
    expect(persisted.chunks).toHaveLength(1);
    expect(persisted.chunks[0].text).toBe(extractedText);
    expect(persisted.entities.map((entity) => entity.name)).toEqual(
      expect.arrayContaining([
        "bengaluru",
        "residents",
        "community",
        "road_highway",
      ]),
    );
    expect(persisted.relationships.length).toBeGreaterThan(0);
    expect(
      persisted.relationships.every(
        (relationship) =>
          relationship.evidenceRef === documentId &&
          relationship.sourcePassage === extractedText,
      ),
    ).toBe(true);
  });

  it("allows authorized upload, rejects citizen upload, and deduplicates the same storage object", async () => {
    const t = convexTest(schema, modules);
    const { projectId, storageId } = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        name: "Document upload project",
        description: "Controlled upload test",
        location: { lat: 4, lng: 4, address: "Upload location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "draft",
        createdAt: 1,
        updatedAt: 1,
        ownerId: "upload-owner",
      });
      await ctx.db.insert("user", {
        authId: "upload-owner",
        name: "Upload owner",
        email: "upload-owner@example.invalid",
        role: "project_manager",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      await ctx.db.insert("user", {
        authId: "upload-citizen",
        name: "Upload citizen",
        email: "upload-citizen@example.invalid",
        role: "citizen",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      const storageId = await ctx.storage.store(
        new Blob(["authorized upload source"], { type: "text/plain" }),
      );
      return { projectId, storageId: storageId.toString() };
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: "upload-owner",
    } as never);
    const owner = t.withIdentity({ subject: "upload-owner" });
    const first = await owner.mutation(api.documents.uploadDocument, {
      projectId,
      storageId,
      fileName: "authorized.txt",
      documentType: "supporting_report",
      provenance: "controlled upload fixture",
      metadata: {},
    });
    const duplicate = await owner.mutation(api.documents.uploadDocument, {
      projectId,
      storageId,
      fileName: "authorized.txt",
      documentType: "supporting_report",
      provenance: "controlled upload fixture",
      metadata: {},
    });
    expect(first.documentId).toBeTruthy();
    expect(first.duplicate).toBe(false);
    expect(duplicate).toMatchObject({
      documentId: first.documentId,
      duplicate: true,
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: "upload-citizen",
    } as never);
    await expect(
      t
        .withIdentity({ subject: "upload-citizen" })
        .mutation(api.documents.uploadDocument, {
          projectId,
          storageId: "citizen-storage-placeholder",
          fileName: "citizen.txt",
          documentType: "supporting_report",
          provenance: "unauthorized fixture",
          metadata: {},
        }),
    ).rejects.toThrow("Unauthorized");
  });

  it("allows failed-document retry once, rejects unauthorized retry, and protects completed documents", async () => {
    const t = convexTest(schema, modules);
    const {
      failedDocumentId,
      completedDocumentId,
      ownerAuthId: retryOwner,
    } = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        name: "Document retry project",
        description: "Controlled retry test",
        location: { lat: 2, lng: 2, address: "Retry location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "draft",
        createdAt: 1,
        updatedAt: 1,
        ownerId: "retry-owner",
      });
      await ctx.db.insert("user", {
        authId: "retry-owner",
        name: "Retry owner",
        email: "retry-owner@example.invalid",
        role: "project_manager",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      await ctx.db.insert("user", {
        authId: "retry-citizen",
        name: "Retry citizen",
        email: "retry-citizen@example.invalid",
        role: "citizen",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      const storageId = await ctx.storage.store(
        new Blob(["retry source"], { type: "text/plain" }),
      );
      const failedDocumentId = await ctx.db.insert("documents", {
        projectId,
        fileName: "failed.txt",
        documentType: "supporting_report",
        mimeType: "text/plain",
        fileSize: 11,
        storageId: storageId.toString(),
        version: 1,
        provenance: "controlled retry fixture",
        uploadStatus: "completed",
        processingStatus: "failed",
        processingError: "Extraction failed",
        processingAttempt: 1,
        entityExtractionStatus: "failed",
        uploadedBy: "retry-owner",
        uploadedAt: 1,
        updatedAt: 1,
        downloadCount: 0,
        metadata: {},
        verificationStatus: "unverified",
      });
      const completedDocumentId = await ctx.db.insert("documents", {
        projectId,
        fileName: "completed.txt",
        documentType: "supporting_report",
        mimeType: "text/plain",
        fileSize: 14,
        storageId: storageId.toString(),
        version: 1,
        provenance: "controlled completed fixture",
        uploadStatus: "completed",
        processingStatus: "completed",
        processingAttempt: 1,
        entityExtractionStatus: "completed",
        uploadedBy: "retry-owner",
        uploadedAt: 1,
        updatedAt: 1,
        downloadCount: 0,
        metadata: {},
        verificationStatus: "unverified",
      });
      return {
        projectId,
        failedDocumentId,
        completedDocumentId,
        ownerAuthId: "retry-owner",
      };
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: "retry-citizen",
    } as never);
    await expect(
      t
        .withIdentity({ subject: "retry-citizen" })
        .mutation(api.documents.retryDocumentProcessing, {
          documentId: failedDocumentId,
        }),
    ).rejects.toThrow("Unauthorized");

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: retryOwner,
    } as never);
    const owner = t.withIdentity({ subject: "retry-owner" });
    const retried = await owner.mutation(
      api.documents.retryDocumentProcessing,
      { documentId: failedDocumentId },
    );
    expect(retried.processingAttempt).toBe(2);
    const status = await owner.query(
      api.documents.getDocumentProcessingStatus,
      { documentId: failedDocumentId },
    );
    expect(status).toMatchObject({
      processingStatus: "pending",
      entityExtractionStatus: "pending",
      lastProcessingAttempt: 2,
      retryEligible: false,
    });
    await expect(
      owner.mutation(api.documents.retryDocumentProcessing, {
        documentId: failedDocumentId,
      }),
    ).rejects.toThrow('Only documents with "failed" status');
    await expect(
      owner.mutation(api.documents.retryDocumentProcessing, {
        documentId: completedDocumentId,
      }),
    ).rejects.toThrow('Only documents with "failed" status');
  });

  it("denies processing status and retry for another project's citizen", async () => {
    const t = convexTest(schema, modules);
    const { documentId } = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert("projects", {
        name: "Cross-project document",
        description: "Controlled cross-project test",
        location: { lat: 3, lng: 3, address: "Denied location" },
        startDate: 1,
        expectedEndDate: null,
        status: "planning",
        publicationStatus: "draft",
        createdAt: 1,
        updatedAt: 1,
        ownerId: "other-owner",
      });
      await ctx.db.insert("user", {
        authId: "cross-citizen",
        name: "Cross citizen",
        email: "cross-citizen@example.invalid",
        role: "citizen",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      const storageId = await ctx.storage.store(
        new Blob(["cross source"], { type: "text/plain" }),
      );
      const documentId = await ctx.db.insert("documents", {
        projectId,
        fileName: "private.txt",
        documentType: "supporting_report",
        mimeType: "text/plain",
        fileSize: 12,
        storageId: storageId.toString(),
        version: 1,
        provenance: "private controlled fixture",
        uploadStatus: "completed",
        processingStatus: "failed",
        processingAttempt: 1,
        entityExtractionStatus: "failed",
        uploadedBy: "other-owner",
        uploadedAt: 1,
        updatedAt: 1,
        downloadCount: 0,
        metadata: {},
        verificationStatus: "unverified",
      });
      return { projectId, documentId };
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: "cross-citizen",
    } as never);
    const citizen = t.withIdentity({ subject: "cross-citizen" });
    await expect(
      citizen.query(api.documents.getDocumentProcessingStatus, { documentId }),
    ).rejects.toThrow("Unauthorized");
    await expect(
      citizen.mutation(api.documents.retryDocumentProcessing, { documentId }),
    ).rejects.toThrow("Unauthorized");
  });

  it("converts binary PDF payloads to base64 without Buffer and retries failed PDFs cleanly", async () => {
    const sampleBytes = new Uint8Array(40 * 1024);
    for (let i = 0; i < sampleBytes.length; i++) {
      sampleBytes[i] = i % 256;
    }
    const expectedBase64 = Buffer.from(sampleBytes).toString("base64");

    vi.stubGlobal("Buffer", undefined);
    vi.stubGlobal("ML_SERVICE_URL", undefined);
    vi.stubEnv("ML_SERVICE_URL", "http://127.0.0.1:8082");
    vi.stubEnv("ML_SERVICE_API_KEY", "test-key");

    expect(arrayBufferToBase64(sampleBytes.buffer)).toBe(expectedBase64);

    const t = convexTest(schema, modules);
    const { projectId, documentId } = await t.run(async (ctx) => {
      const pid = await ctx.db.insert("projects", {
        name: "PDF Worker Binary Test",
        description: "Verify Buffer-free PDF binary extraction",
        location: { lat: 12.97, lng: 77.59, address: "Bengaluru" },
        startDate: 1,
        expectedEndDate: null,
        status: "active",
        publicationStatus: "published",
        createdAt: 1,
        updatedAt: 1,
        ownerId: ownerAuthId,
      });
      await ctx.db.insert("user", {
        authId: ownerAuthId,
        name: "Document worker owner",
        email: "document-owner@example.invalid",
        role: "project_manager",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: 1,
      });
      const pdfBytes = new Uint8Array([
        0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x00, 0xff, 0x80,
      ]);
      const storageId = await ctx.storage.store(
        new Blob([pdfBytes], { type: "application/pdf" }),
      );
      const did = await ctx.db.insert("documents", {
        projectId: pid,
        fileName: "binary-test.pdf",
        documentType: "DPR",
        mimeType: "application/pdf",
        fileSize: pdfBytes.byteLength,
        storageId: storageId.toString(),
        version: 1,
        provenance: "official_upload",
        uploadStatus: "completed",
        processingStatus: "pending",
        processingAttempt: 0,
        entityExtractionStatus: "pending",
        verificationStatus: "unverified",
        uploadedBy: ownerAuthId,
        uploadedAt: 1,
        updatedAt: 1,
        downloadCount: 0,
        metadata: {},
      });
      return { projectId: pid, documentId: did };
    });

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: ownerAuthId,
    } as never);

    // First attempt fails (simulated ML outage)
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValueOnce(new Error("Simulated ML service outage")),
    );
    await expect(
      t.action(internal.document_processing_worker.processDocumentExtraction, {
        documentId,
      }),
    ).rejects.toThrow("ML service extraction request failed");

    const failedDoc = await t.run((ctx) => ctx.db.get(documentId));
    expect(failedDoc?.processingStatus).toBe("failed");
    expect(failedDoc?.processingAttempt).toBe(1);

    // Retry via official mutation and succeed without Buffer
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({
        text: "Bengaluru Metro DPR environmental assessment.",
        chunks: [
          {
            chunk_index: 0,
            text: "Bengaluru Metro DPR environmental assessment.",
          },
        ],
        metadata: { pages: 1 },
        extraction_method: "pdf_extract",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const owner = t.withIdentity({ subject: ownerAuthId });
    await owner.mutation(api.documents.retryDocumentProcessing, { documentId });
    const retriedResult = await t.action(
      internal.document_processing_worker.processDocumentExtraction,
      { documentId },
    );

    expect(retriedResult.success).toBe(true);
    expect(retriedResult.extractionMethod).toBe("pdf_extract");
    const sentPayload = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body ?? "{}"),
    );
    expect(sentPayload.file_content).toBe(
      "JVBERi0xLjQKAP+A", // exact base64 of [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x00, 0xff, 0x80]
    );

    const chunks = await t.run((ctx) =>
      ctx.db
        .query("document_texts")
        .withIndex("by_project_document", (q) =>
          q.eq("projectId", projectId).eq("documentId", documentId),
        )
        .collect(),
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.documentId).toBe(documentId);
    expect(chunks[0]?.extractionMethod).toBe("pdf_extract");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
});

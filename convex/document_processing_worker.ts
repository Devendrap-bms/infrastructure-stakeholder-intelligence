import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";

// Maximum Convex document size: 1 MiB
// Maximum chunk UTF-8 byte size: 30 KiB (conservative for Telugu/Kannada 3 bytes/char)
const MAX_CHUNK_BYTE_SIZE = 30 * 1024;

function getUtf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).byteLength;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function validateChunkSize(text: string): void {
  const byteLength = getUtf8ByteLength(text);
  if (byteLength > MAX_CHUNK_BYTE_SIZE) {
    throw new Error(
      `Chunk exceeds maximum UTF-8 byte size: ${byteLength} bytes > ${MAX_CHUNK_BYTE_SIZE} bytes (30 KiB)`,
    );
  }
}

// Helper: fetch with timeout (same pattern as citizen_feedback.ts classifySingleFeedback)
async function fetchWithTimeout(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {},
): Promise<Response> {
  const { timeoutMs = 30000, ...fetchOptions } = options;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
    });
    return response;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      const timeoutError = new Error("Request timeout");
      (timeoutError as any).code = "TIMEOUT";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

// ============================================================
// Internal queries for worker (no auth - system context)
// ============================================================

export const getDocumentForProcessingWorker = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx: any, args: any) => {
    const document = await ctx.db.get(args.documentId);
    if (!document) return null;
    return {
      _id: document._id,
      projectId: document.projectId,
      fileName: document.fileName,
      mimeType: document.mimeType,
      storageId: document.storageId,
      version: document.version,
      processingAttempt: document.processingAttempt,
      processingStatus: document.processingStatus,
    };
  },
});

export const getDocumentDownloadUrlForWorker = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx: any, args: any) => {
    const document = await ctx.db.get(args.documentId);
    if (!document) throw new Error("Document not found");
    const downloadUrl = await ctx.storage.getUrl(document.storageId);
    if (!downloadUrl) throw new Error("Document storage URL is unavailable");
    return { downloadUrl };
  },
});

export const getPendingDocumentsForWorker = internalQuery({
  args: { projectId: v.optional(v.id("projects")) },
  handler: async (ctx: any, args: any) => {
    let q: any = ctx.db.query("documents");
    if (args.projectId) {
      q = q.withIndex("by_project", (query: any) =>
        query.eq("projectId", args.projectId),
      );
    }
    q = q.filter((query: any) =>
      query.eq(query.field("processingStatus"), "pending"),
    );
    return await q.limit(10).collect();
  },
});

// ============================================================
// Internal mutations for worker (no auth - system context)
// ============================================================

export const claimDocumentForWorker = internalMutation({
  args: {
    documentId: v.id("documents"),
  },
  handler: async (ctx: any, args: any) => {
    const document = await ctx.db.get(args.documentId);
    if (!document) throw new Error("Document not found");

    const now = Date.now();
    const isExpiredLease =
      document.processingStatus === "processing" &&
      document.processingLeaseExpiresAt !== undefined &&
      document.processingLeaseExpiresAt < now;

    if (document.processingStatus !== "pending" && !isExpiredLease) {
      return {
        claimed: false,
        processingStatus: document.processingStatus,
        processingAttempt: document.processingAttempt,
      };
    }

    const newAttempt = (document.processingAttempt ?? 0) + 1;
    await ctx.db.patch(args.documentId, {
      processingStatus: "processing",
      processingAttempt: newAttempt,
      processingError: undefined,
      processingLeaseExpiresAt: now + 5 * 60 * 1000,
      updatedAt: now,
    });

    return {
      claimed: true,
      processingStatus: "processing",
      processingAttempt: newAttempt,
    };
  },
});

export const setDocumentTotalChunksForWorker = internalMutation({
  args: {
    documentId: v.id("documents"),
    totalChunks: v.number(),
  },
  handler: async (ctx: any, args: any) => {
    const document = await ctx.db.get(args.documentId);
    if (!document) throw new Error("Document not found");
    if (!Number.isInteger(args.totalChunks) || args.totalChunks < 1) {
      throw new Error("Expected total chunk count must be a positive integer");
    }
    await ctx.db.patch(args.documentId, {
      totalChunks: args.totalChunks,
      updatedAt: Date.now(),
    });
    return { success: true, documentId: args.documentId };
  },
});

export const storeDocumentTextChunkForWorker = internalMutation({
  args: {
    documentId: v.id("documents"),
    chunkIndex: v.number(),
    text: v.string(),
    extractionMethod: v.union(
      v.literal("pdf_extract"),
      v.literal("txt_parse"),
      v.literal("doc_parse"),
      v.literal("docx_parse"),
    ),
    processingAttempt: v.number(),
  },
  handler: async (ctx: any, args: any) => {
    const document = await ctx.db.get(args.documentId);
    if (!document) throw new Error("Document not found");
    if (document.processingStatus !== "processing") {
      throw new Error(
        'Document must be in "processing" status to store extracted text',
      );
    }
    if (document.processingAttempt !== args.processingAttempt) {
      throw new Error(
        `Stale processing attempt: document is at attempt ${document.processingAttempt}, request was for attempt ${args.processingAttempt}`,
      );
    }
    validateChunkSize(args.text);

    const existingChunk = await ctx.db
      .query("document_texts")
      .withIndex("by_document_version", (q: any) =>
        q
          .eq("documentId", args.documentId)
          .eq("documentVersion", document.version)
          .eq("processingAttempt", args.processingAttempt),
      )
      .filter((q: any) => q.eq(q.field("chunkIndex"), args.chunkIndex))
      .first();

    if (existingChunk) {
      await ctx.db.patch(existingChunk._id, {
        text: args.text,
        extractionMethod: args.extractionMethod,
        extractedAt: Date.now(),
      });
      return { success: true, chunkId: existingChunk._id, updated: true };
    }

    const now = Date.now();
    const chunkId = await ctx.db.insert("document_texts", {
      documentId: args.documentId,
      projectId: document.projectId,
      documentVersion: document.version,
      processingAttempt: args.processingAttempt,
      chunkIndex: args.chunkIndex,
      text: args.text,
      extractionMethod: args.extractionMethod,
      extractedAt: now,
    });

    return { success: true, chunkId, updated: false };
  },
});

export const markDocumentProcessingCompletedForWorker = internalMutation({
  args: {
    documentId: v.id("documents"),
    processingAttempt: v.number(),
  },
  handler: async (ctx: any, args: any) => {
    const document = await ctx.db.get(args.documentId);
    if (!document) throw new Error("Document not found");
    if (document.processingStatus !== "processing") {
      throw new Error(
        `Document must be in "processing" status to mark as completed (current: ${document.processingStatus})`,
      );
    }
    if (document.processingAttempt !== args.processingAttempt) {
      throw new Error(
        `Stale worker detected: attempt ${args.processingAttempt} cannot complete document ${args.documentId} (current: ${document.processingAttempt})`,
      );
    }
    if (document.totalChunks === undefined || document.totalChunks < 1) {
      throw new Error(
        "Document cannot complete before expected chunks are recorded",
      );
    }

    if (document.totalChunks > 0) {
      const actualChunks = await ctx.db
        .query("document_texts")
        .withIndex("by_document_version", (q: any) =>
          q
            .eq("documentId", args.documentId)
            .eq("documentVersion", document.version)
            .eq("processingAttempt", document.processingAttempt),
        )
        .collect();

      if (actualChunks.length !== document.totalChunks) {
        throw new Error(
          `Chunk count mismatch: expected ${document.totalChunks}, found ${actualChunks.length}. All chunks must be persisted before completion.`,
        );
      }

      const sortedChunks = actualChunks.sort(
        (a: any, b: any) => a.chunkIndex - b.chunkIndex,
      );
      for (let i = 0; i < sortedChunks.length; i++) {
        if (sortedChunks[i].chunkIndex !== i) {
          throw new Error(
            `Chunk index gap or duplicate: expected index ${i}, found ${sortedChunks[i].chunkIndex}`,
          );
        }
      }

      for (const chunk of actualChunks) {
        if (chunk.processingAttempt !== document.processingAttempt) {
          throw new Error(
            `Stale chunk detected: chunk belongs to attempt ${chunk.processingAttempt}, not current attempt ${document.processingAttempt}`,
          );
        }
      }
    }

    await ctx.db.patch(args.documentId, {
      entityExtractionStatus: "processing",
      processingLeaseExpiresAt: Date.now() + 5 * 60 * 1000,
      updatedAt: Date.now(),
    });

    // Schedule entity extraction for Knowledge Graph integration
    await ctx.scheduler.runAfter(
      0,
      internal.document_kb_integration.extractEntitiesFromDocumentInternal,
      {
        documentId: args.documentId,
        processingAttempt: args.processingAttempt,
      },
    );

    return {
      success: true,
      documentId: args.documentId,
      processingStatus: "processing",
      stage: "entity_extraction",
    };
  },
});

export const markDocumentProcessingFailedForWorker = internalMutation({
  args: {
    documentId: v.id("documents"),
    errorMessage: v.string(),
    processingAttempt: v.number(),
  },
  handler: async (ctx: any, args: any) => {
    const document = await ctx.db.get(args.documentId);
    if (!document) throw new Error("Document not found");
    if (document.processingStatus !== "processing") {
      throw new Error(
        `Document must be in "processing" status to mark as failed (current: ${document.processingStatus})`,
      );
    }
    if (document.processingAttempt !== args.processingAttempt) {
      throw new Error(
        `Stale worker detected: attempt ${args.processingAttempt} cannot mark document ${args.documentId} as failed (current: ${document.processingAttempt})`,
      );
    }

    await ctx.db.patch(args.documentId, {
      processingStatus: "failed",
      processingError: args.errorMessage.slice(0, 1000),
      processingLeaseExpiresAt: undefined,
      entityExtractionStatus: "pending",
      updatedAt: Date.now(),
    });

    return { success: true, documentId: args.documentId };
  },
});

// ============================================================
// Main worker action - orchestrates document text extraction
// ============================================================

export const processDocumentExtraction = internalAction({
  args: {
    documentId: v.id("documents"),
  },
  handler: async (ctx: any, args: any) => {
    const ML_SERVICE_URL = process.env.ML_SERVICE_URL;
    const ML_SERVICE_API_KEY = process.env.ML_SERVICE_API_KEY;

    if (!ML_SERVICE_URL) {
      throw new Error("ML_SERVICE_URL not configured");
    }
    if (!ML_SERVICE_API_KEY) {
      throw new Error("ML_SERVICE_API_KEY not configured");
    }

    // Claim document for processing (transitions pending -> processing and increments attempt)
    const claim: any = await ctx.runMutation(
      internal.document_processing_worker.claimDocumentForWorker,
      { documentId: args.documentId },
    );
    if (!claim?.claimed) {
      return {
        success: false,
        skipped: true,
        documentId: args.documentId,
        processingStatus: claim?.processingStatus,
      };
    }

    // Get document info (storage ID, mime type, etc.)
    const docInfo: any = await ctx.runQuery(
      internal.document_processing_worker.getDocumentForProcessingWorker,
      { documentId: args.documentId },
    );
    if (!docInfo) throw new Error("Document not found");

    try {
      // Read file from Convex storage (prefer direct storage.get in action, fallback to signed URL)
      let fileBuffer: ArrayBuffer;
      const directBlob = ctx.storage?.get
        ? await ctx.storage.get(docInfo.storageId)
        : null;
      if (directBlob) {
        fileBuffer = await directBlob.arrayBuffer();
      } else {
        const { downloadUrl }: any = await ctx.runQuery(
          internal.document_processing_worker.getDocumentDownloadUrlForWorker,
          { documentId: args.documentId },
        );

        try {
          const response = await fetchWithTimeout(downloadUrl, {
            timeoutMs: 60000,
          });
          if (!response.ok) {
            throw new Error(
              `Failed to download document: HTTP ${response.status}`,
            );
          }
          fileBuffer = await response.arrayBuffer();
        } catch (error) {
          throw new Error(
            `Document download failed: ${
              error instanceof Error ? error.message : "Connection failed"
            }`,
          );
        }
      }

      if (fileBuffer.byteLength === 0) {
        throw new Error("Downloaded document is empty (0 bytes)");
      }
      const base64Content = arrayBufferToBase64(fileBuffer);

      // Call ML service /extract-text endpoint
      let extractResponse: Response;
      try {
        extractResponse = await fetchWithTimeout(
          `${ML_SERVICE_URL}/extract-text`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${ML_SERVICE_API_KEY}`,
            },
            body: JSON.stringify({
              file_content: base64Content,
              file_type: docInfo.mimeType,
              file_info: docInfo.fileName,
            }),
            timeoutMs: 120000,
          },
        );
      } catch (error) {
        throw new Error(
          `ML service extraction request failed: ${
            error instanceof Error ? error.message : "Connection failed"
          }`,
        );
      }

      if (!extractResponse.ok) {
        let errorBody: any = {};
        try {
          errorBody = await extractResponse.json();
        } catch {
          // Ignore JSON parse errors
        }
        throw new Error(
          `ML service extraction error: ${extractResponse.status} ${
            errorBody.error || errorBody.detail || extractResponse.statusText
          }`,
        );
      }

      let extractResult: any;
      try {
        extractResult = await extractResponse.json();
      } catch {
        throw new Error("ML service returned invalid extraction JSON");
      }

      // Map extraction method to Convex enum
      let extractionMethod:
        | "pdf_extract"
        | "txt_parse"
        | "doc_parse"
        | "docx_parse";
      switch (extractResult.extraction_method) {
        case "pdf_extract":
          extractionMethod = "pdf_extract";
          break;
        case "txt_parse":
          extractionMethod = "txt_parse";
          break;
        case "docx_parse":
          extractionMethod = "docx_parse";
          break;
        case "doc_parse":
          extractionMethod = "doc_parse";
          break;
        default:
          extractionMethod = "txt_parse";
      }

      const chunks: any[] = extractResult.chunks || [];
      if (chunks.length === 0) {
        await ctx.runMutation(
          internal.document_processing_worker
            .markDocumentProcessingFailedForWorker,
          {
            documentId: args.documentId,
            errorMessage: "No extractable text found in document",
            processingAttempt: docInfo.processingAttempt,
          },
        );
        return {
          success: false,
          documentId: args.documentId,
          error: "No extractable text found",
        };
      }

      // Set expected total chunk count
      await ctx.runMutation(
        internal.document_processing_worker.setDocumentTotalChunksForWorker,
        { documentId: args.documentId, totalChunks: chunks.length },
      );

      // Store each chunk
      for (const chunk of chunks) {
        await ctx.runMutation(
          internal.document_processing_worker.storeDocumentTextChunkForWorker,
          {
            documentId: args.documentId,
            chunkIndex: chunk.chunk_index ?? chunk.chunkIndex ?? 0,
            text: chunk.text,
            extractionMethod,
            processingAttempt: docInfo.processingAttempt,
          },
        );
      }

      // Mark processing completed (schedules entity extraction via scheduler)
      const completed: any = await ctx.runMutation(
        internal.document_processing_worker
          .markDocumentProcessingCompletedForWorker,
        {
          documentId: args.documentId,
          processingAttempt: docInfo.processingAttempt,
        },
      );

      return {
        success: true,
        documentId: args.documentId,
        chunksStored: chunks.length,
        extractionMethod,
        stage: completed.stage,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Document processing failed";
      await ctx.runMutation(
        internal.document_processing_worker
          .markDocumentProcessingFailedForWorker,
        {
          documentId: args.documentId,
          errorMessage,
          processingAttempt: docInfo.processingAttempt,
        },
      );
      throw error;
    }
  },
});

export const processPendingDocuments = internalAction({
  args: { projectId: v.optional(v.id("projects")) },
  handler: async (ctx: any, args: any) => {
    const pending: any[] = await ctx.runQuery(
      internal.document_processing_worker.getPendingDocumentsForWorker,
      { projectId: args.projectId },
    );

    let processed = 0;
    let failed = 0;
    for (const doc of pending) {
      try {
        await ctx.runAction(
          internal.document_processing_worker.processDocumentExtraction,
          { documentId: doc._id },
        );
        processed++;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unknown error";
        console.error(`Document extraction failed for ${doc._id}: ${message}`);
        failed++;
      }
    }

    return { processed, failed, total: pending.length };
  },
});

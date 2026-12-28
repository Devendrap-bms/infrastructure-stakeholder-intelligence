import { v } from "convex/values";
import { documentVisibilityValidator } from "./project_fields";
import { mutation, query, httpAction } from "./_generated/server";
import { authComponent } from "./auth";
import { internal } from "./_generated/api";

// File size limits
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

// Allowed MIME types for document upload
const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];
const MIME_TYPE_BY_EXTENSION: Record<string, string> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

// Document type constants (not used yet, but kept for future validation)
const _DOCUMENT_TYPES = [
  "DPR",
  "EIA",
  "ESIA",
  "EMP",
  "SIA",
  "feasibility_report",
  "public_hearing_record",
] as const;

// Get current application user from Better Auth
type AppUser = {
  authId: string;
  name: string;
  email: string;
  role:
    | "admin"
    | "department_admin"
    | "project_manager"
    | "analyst"
    | "citizen";
  verificationStatus: "unverified" | "verified";
  isBlocked: boolean;
  registrationCompleted: boolean;
  createdAt: number;
  departmentId?: string;
};

function validateFileName(fileName: string) {
  const trimmedName = fileName.trim();
  if (
    trimmedName.length === 0 ||
    trimmedName.length > 255 ||
    /[\\/\0]/.test(trimmedName)
  ) {
    throw new Error("Invalid file name");
  }
  return trimmedName;
}

function validateSupportedFile(fileName: string, mimeType: string) {
  const normalizedName = validateFileName(fileName);
  const extension = normalizedName
    .slice(normalizedName.lastIndexOf("."))
    .toLowerCase();
  if (
    !ALLOWED_MIME_TYPES.includes(mimeType) ||
    MIME_TYPE_BY_EXTENSION[extension] !== mimeType
  ) {
    throw new Error("Only PDF, TXT, and DOCX documents are supported");
  }
  return normalizedName;
}

async function getCurrentAppUser(ctx: unknown): Promise<AppUser | null> {
  const db = (ctx as any).db;

  const betterAuthUser = await authComponent.safeGetAuthUser(ctx as any);
  if (!betterAuthUser) return null;

  // Cast the user object to get proper type inference
  const userRecord = betterAuthUser as { _id: string };

  const user = await db
    .query("user")
    .withIndex("authId", (q: { eq: (key: string, value: string) => unknown }) =>
      q.eq("authId", userRecord._id),
    )
    .first();

  return user ?? null;
}

async function checkUserAuthorized(ctx: unknown): Promise<AppUser> {
  const user = await getCurrentAppUser(ctx);
  if (!user) throw new Error("Not authenticated");
  if (user.isBlocked) throw new Error("Account is blocked");
  if (!user.registrationCompleted) throw new Error("Account not registered");
  return user;
}

// Check if user has access to a project (is owner or member)
async function checkProjectAccess(
  ctx: unknown,
  projectId: string,
  currentUser: AppUser,
): Promise<"owner" | "member" | "none"> {
  const db = (ctx as any).db;

  const project = await db.get(projectId);
  if (!project) throw new Error("Project not found");

  if (currentUser.role === "citizen") return "none";
  if (currentUser.role === "admin") {
    return project.ownerId === currentUser.authId ? "owner" : "none";
  }

  if (project.ownerId === currentUser.authId) return "owner";

  const membership = (await db
    .query("project_members")
    .withIndex("project_user", (q: any) =>
      q.eq("projectId", projectId).eq("userId", currentUser.authId),
    )
    .first()) as any;

  return membership ? "member" : "none";
}

async function checkDocumentWriteAccess(
  ctx: unknown,
  projectId: string,
  currentUser: AppUser,
  accessLevel: "owner" | "member" | "none",
) {
  if (accessLevel === "none") {
    throw new Error("You don't have permission to access this project");
  }
  if (currentUser.role === "admin") {
    if (accessLevel !== "owner") {
      throw new Error("You don't have permission to access this project");
    }
    return;
  }
  if (
    currentUser.role !== "project_manager" &&
    currentUser.role !== "department_admin"
  ) {
    throw new Error("You don't have permission to modify documents in this project");
  }
  if (accessLevel === "owner") return;

  const membership = await (ctx as any).db
    .query("project_members")
    .withIndex("project_user", (q: any) =>
      q.eq("projectId", projectId).eq("userId", currentUser.authId),
    )
    .first();
  if (membership?.role !== "editor") {
    throw new Error("You don't have permission to modify documents in this project");
  }
}

// Generate a pre-signed upload URL for document upload
// Frontend flow:
// 1. Call this function to get upload URL
// 2. Upload file directly to URL (client-side)
// 3. Call storeDocument to save metadata
export const generateUploadUrl = mutation({
  args: {
    projectId: v.id("projects"),
    fileName: v.string(),
    documentType: v.union(
      v.literal("DPR"),
      v.literal("EIA"),
      v.literal("ESIA"),
      v.literal("EMP"),
      v.literal("SIA"),
      v.literal("feasibility_report"),
      v.literal("public_hearing_record"),
      v.literal("project_proposal"),
      v.literal("technical_design"),
      v.literal("engineering_drawings"),
      v.literal("structural_design"),
      v.literal("boq"),
      v.literal("construction_specifications"),
      v.literal("tender_notice"),
      v.literal("work_order"),
      v.literal("contract_agreement"),
      v.literal("monthly_progress_report"),
      v.literal("inspection_report"),
      v.literal("audit_report"),
      v.literal("completion_report"),
      v.literal("land_acquisition"),
      v.literal("noc"),
      v.literal("geographical_map"),
      v.literal("site_photograph"),
      v.literal("supporting_report"),
    ),
    mimeType: v.string(),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );

    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    await checkDocumentWriteAccess(
      ctx,
      args.projectId,
      currentUser,
      accessLevel,
    );
    validateSupportedFile(args.fileName, args.mimeType);

    const uploadUrl = await ctx.storage.generateUploadUrl();

    return { uploadUrl };
  },
});

// Store document metadata after successful upload (validates actual file metadata)
export const storeDocument = mutation({
  args: {
    projectId: v.id("projects"),
    storageId: v.string(),
    fileName: v.string(),
    documentType: v.union(
      v.literal("DPR"),
      v.literal("EIA"),
      v.literal("ESIA"),
      v.literal("EMP"),
      v.literal("SIA"),
      v.literal("feasibility_report"),
      v.literal("public_hearing_record"),
      v.literal("project_proposal"),
      v.literal("technical_design"),
      v.literal("engineering_drawings"),
      v.literal("structural_design"),
      v.literal("boq"),
      v.literal("construction_specifications"),
      v.literal("tender_notice"),
      v.literal("work_order"),
      v.literal("contract_agreement"),
      v.literal("monthly_progress_report"),
      v.literal("inspection_report"),
      v.literal("audit_report"),
      v.literal("completion_report"),
      v.literal("land_acquisition"),
      v.literal("noc"),
      v.literal("geographical_map"),
      v.literal("site_photograph"),
      v.literal("supporting_report"),
    ),
    provenance: v.string(),
    // Defaults to "internal": documents are never public unless chosen
    visibility: v.optional(documentVisibilityValidator),
    metadata: v.object({
      pages: v.optional(v.number()),
      author: v.optional(v.string()),
      title: v.optional(v.string()),
      description: v.optional(v.string()),
    }),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );

    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }
    await checkDocumentWriteAccess(
      ctx,
      args.projectId,
      currentUser,
      accessLevel,
    );

    const storageMetadata = (await (ctx.db as any).system.get(
      "_storage",
      args.storageId,
    )) as { size?: number; contentType?: string } | null;

    if (!storageMetadata) {
      throw new Error("Storage object not found for provided storageId");
    }

    const actualFileSize = storageMetadata.size;
    if (
      actualFileSize === undefined ||
      actualFileSize <= 0 ||
      actualFileSize > MAX_FILE_SIZE
    ) {
      throw new Error("File size must be between 1 byte and 50MB");
    }

    const actualContentType = storageMetadata.contentType;
    if (!actualContentType) {
      throw new Error("Uploaded file is missing a content type");
    }
    const fileName = validateSupportedFile(args.fileName, actualContentType);

    const now = Date.now();

    const existingDocument = await ctx.db
      .query("documents")
      .filter((q: any) =>
        q.and(
          q.eq(q.field("projectId"), args.projectId),
          q.eq(q.field("storageId"), args.storageId),
        ),
      )
      .first();
    if (existingDocument) {
      return { documentId: existingDocument._id, duplicate: true };
    }

    const documentId = await ctx.db.insert("documents", {
      projectId: args.projectId,
      fileName,
      documentType: args.documentType,
      mimeType: actualContentType,
      fileSize: actualFileSize,
      storageId: args.storageId,
      version: 1,
      provenance: args.provenance,
      uploadStatus: "completed",
      processingStatus: "pending",
      processingAttempt: 0,
      entityExtractionStatus: "pending",
      totalChunks: undefined,
      verificationStatus: "unverified",
      uploadedBy: currentUser.authId,
      visibility: args.visibility ?? "internal",
      uploadedAt: now,
      updatedAt: now,
      downloadCount: 0,
      metadata: {
        pages: args.metadata.pages,
        author: args.metadata.author,
        title: args.metadata.title,
        description: args.metadata.description,
      },
    });

    await ctx.scheduler.runAfter(
      0,
      internal.document_processing_worker.processDocumentExtraction,
      { documentId },
    );

    return { documentId, duplicate: false };
  },
});

// Upload a document to a project (combined flow with metadata validation)
export const uploadDocument = mutation({
  args: {
    projectId: v.id("projects"),
    storageId: v.string(),
    fileName: v.string(),
    documentType: v.union(
      v.literal("DPR"),
      v.literal("EIA"),
      v.literal("ESIA"),
      v.literal("EMP"),
      v.literal("SIA"),
      v.literal("feasibility_report"),
      v.literal("public_hearing_record"),
      v.literal("project_proposal"),
      v.literal("technical_design"),
      v.literal("engineering_drawings"),
      v.literal("structural_design"),
      v.literal("boq"),
      v.literal("construction_specifications"),
      v.literal("tender_notice"),
      v.literal("work_order"),
      v.literal("contract_agreement"),
      v.literal("monthly_progress_report"),
      v.literal("inspection_report"),
      v.literal("audit_report"),
      v.literal("completion_report"),
      v.literal("land_acquisition"),
      v.literal("noc"),
      v.literal("geographical_map"),
      v.literal("site_photograph"),
      v.literal("supporting_report"),
    ),
    provenance: v.string(),
    // Defaults to "internal": documents are never public unless chosen
    visibility: v.optional(documentVisibilityValidator),
    metadata: v.object({
      pages: v.optional(v.number()),
      author: v.optional(v.string()),
      title: v.optional(v.string()),
      description: v.optional(v.string()),
    }),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );

    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }
    await checkDocumentWriteAccess(
      ctx,
      args.projectId,
      currentUser,
      accessLevel,
    );

    const storageMetadata = (await (ctx.db as any).system.get(
      "_storage",
      args.storageId,
    )) as { size?: number; contentType?: string } | null;

    if (!storageMetadata) {
      throw new Error("Storage object not found for provided storageId");
    }

    const actualFileSize = storageMetadata.size;
    if (
      actualFileSize === undefined ||
      actualFileSize <= 0 ||
      actualFileSize > MAX_FILE_SIZE
    ) {
      throw new Error("File size must be between 1 byte and 50MB");
    }

    const actualContentType = storageMetadata.contentType;
    if (!actualContentType) {
      throw new Error("Uploaded file is missing a content type");
    }
    const fileName = validateSupportedFile(args.fileName, actualContentType);

    const now = Date.now();

    const existingDocument = await ctx.db
      .query("documents")
      .filter((q: any) =>
        q.and(
          q.eq(q.field("projectId"), args.projectId),
          q.eq(q.field("storageId"), args.storageId),
        ),
      )
      .first();
    if (existingDocument) {
      return { documentId: existingDocument._id, duplicate: true };
    }

    const documentId = await ctx.db.insert("documents", {
      projectId: args.projectId,
      fileName,
      documentType: args.documentType,
      mimeType: actualContentType,
      fileSize: actualFileSize,
      storageId: args.storageId,
      version: 1,
      provenance: args.provenance,
      uploadStatus: "completed",
      processingStatus: "pending",
      processingAttempt: 0,
      entityExtractionStatus: "pending",
      totalChunks: undefined,
      verificationStatus: "unverified",
      uploadedBy: currentUser.authId,
      visibility: args.visibility ?? "internal",
      uploadedAt: now,
      updatedAt: now,
      downloadCount: 0,
      metadata: {
        pages: args.metadata.pages,
        author: args.metadata.author,
        title: args.metadata.title,
        description: args.metadata.description,
      },
    });

    await ctx.scheduler.runAfter(
      0,
      internal.document_processing_worker.processDocumentExtraction,
      { documentId },
    );

    return { documentId, duplicate: false };
  },
});

// Get a document by ID (with access check)
export const getDocument = query({
  args: { documentId: v.id("documents") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    // Check project access
    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );

    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    return document;
  },
});

// Consolidated, safe processing status for authorized project users.
export const getDocumentProcessingStatus = query({
  args: { documentId: v.id("documents") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    const chunks = await ctx.db
      .query("document_texts")
      .withIndex("by_document_version", (q: any) =>
        q
          .eq("documentId", args.documentId)
          .eq("documentVersion", document.version)
          .eq("processingAttempt", document.processingAttempt),
      )
      .collect();

    const relationships = await ctx.db
      .query("graph_relationships")
      .withIndex("by_evidence", (q: any) =>
        q.eq("evidenceRef", args.documentId),
      )
      .collect();

    const failureReason =
      document.processingStatus === "failed"
        ? document.processingError
            ?.replace(
              /(?:Bearer\s+|password=|api[_-]?key=)[^\s,]+/gi,
              "[REDACTED]",
            )
            .slice(0, 1000)
        : undefined;

    return {
      documentId: document._id,
      fileName: document.fileName,
      projectId: document.projectId,
      documentType: document.documentType,
      uploadStatus: document.uploadStatus,
      processingStatus: document.processingStatus,
      entityExtractionStatus: document.entityExtractionStatus,
      processingProgress:
        document.totalChunks !== undefined && document.totalChunks > 0
          ? {
              storedChunks: chunks.length,
              totalChunks: document.totalChunks,
            }
          : {
              storedChunks: chunks.length,
              totalChunks: document.totalChunks ?? 0,
            },
      evidenceStatus:
        document.entityExtractionStatus === "completed"
          ? "generated"
          : document.entityExtractionStatus === "failed"
            ? "failed"
            : "pending",
      evidenceRelationshipCount: relationships.length,
      lastProcessingAttempt: document.processingAttempt,
      failureReason,
      retryEligible:
        document.processingStatus === "failed" &&
        (currentUser.role === "admin" ||
          currentUser.role === "project_manager" ||
          currentUser.role === "department_admin"),
      verificationStatus: document.verificationStatus,
      updatedAt: document.updatedAt,
    };
  },
});

// Get download URL for a document
export const getDownloadUrl = query({
  args: { documentId: v.id("documents") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    // Check project access
    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );

    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    const downloadUrl = await ctx.storage.getUrl(document.storageId);
    if (!downloadUrl) throw new Error("Document storage URL is unavailable");

    return { downloadUrl, document };
  },
});

// List all documents for a project
export const listProjectDocuments = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );

    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    const documents = await ctx.db
      .query("documents")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    return documents;
  },
});

// Update document metadata
export const updateDocument = mutation({
  args: {
    documentId: v.id("documents"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    metadata: v.optional(
      v.object({
        pages: v.optional(v.number()),
        author: v.optional(v.string()),
        title: v.optional(v.string()),
        description: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    // Only owner can update
    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel !== "owner") {
      throw new Error("Unauthorized: Project owner access required");
    }

    const updates: Record<string, unknown> = {};
    if (args.title !== undefined) updates.title = args.title;
    if (args.description !== undefined) updates.description = args.description;
    if (args.metadata !== undefined) updates.metadata = args.metadata;

    updates.updatedAt = Date.now();

    await ctx.db.patch(args.documentId, updates);

    return { success: true };
  },
});

// Delete a document (only owner, with storage cleanup)
export const deleteDocument = mutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    // Only owner can delete
    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel !== "owner") {
      throw new Error("Unauthorized: Project owner access required");
    }

    await ctx.storage.delete(document.storageId);

    // Delete document record
    await ctx.db.delete(args.documentId);

    return { success: true };
  },
});

// ============================================================
// Document Processing Lifecycle - Text Extraction Foundation
// ============================================================

// Atomically claim a pending document for processing
// Prevents concurrent processing by other workers using optimistic locking
export const claimDocumentForProcessing = mutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    const now = Date.now();
    const isPending = document.processingStatus === "pending";
    const isExpiredClaim =
      document.processingStatus === "processing" &&
      ((document.processingLeaseExpiresAt !== undefined &&
        document.processingLeaseExpiresAt <= now) ||
        (document.processingLeaseExpiresAt === undefined &&
          document.updatedAt <= now - 10 * 60 * 1000));
    if (!isPending && !isExpiredClaim) {
      throw new Error(
        `Document not available for processing (current status: ${document.processingStatus})`,
      );
    }

    // Check project access
    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }
    await checkDocumentWriteAccess(
      ctx,
      document.projectId,
      currentUser,
      accessLevel,
    );

    // Update status to "processing" and increment processingAttempt - patch is atomic
    const newAttempt = (document.processingAttempt ?? 0) + 1;
    await ctx.db.patch(args.documentId, {
      processingStatus: "processing",
      processingError: undefined,
      processingAttempt: newAttempt,
      processingLeaseExpiresAt: now + 5 * 60 * 1000,
      updatedAt: now,
    });

    return {
      success: true,
      documentId: args.documentId,
      processingAttempt: newAttempt,
    };
  },
});

// Atomically mark claim as failed (for extraction errors)
export const markDocumentProcessingFailed = mutation({
  args: {
    documentId: v.id("documents"),
    errorMessage: v.string(),
    processingAttempt: v.number(),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    if (document.processingStatus !== "processing") {
      throw new Error(
        `Document must be in "processing" status to mark as failed (current: ${document.processingStatus})`,
      );
    }

    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }
    await checkDocumentWriteAccess(
      ctx,
      document.projectId,
      currentUser,
      accessLevel,
    );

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

// Set expected total chunk count when processing begins
// This must be called before storing chunks for the current version
export const setDocumentTotalChunks = mutation({
  args: {
    documentId: v.id("documents"),
    totalChunks: v.number(),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    if (document.processingStatus !== "processing") {
      throw new Error(
        `Document must be in "processing" status to set total chunks (current: ${document.processingStatus})`,
      );
    }

    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }
    await checkDocumentWriteAccess(
      ctx,
      document.projectId,
      currentUser,
      accessLevel,
    );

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

// ============================================================
// Text Extraction Chunk Persistence (with UTF-8 byte size validation)
// ============================================================

// Maximum Convex document size: 1 MiB = 1,048,576 bytes
// Maximum chunk UTF-8 byte size: 30 KiB = 30,720 bytes (conservative for Telugu/Kannada 3 bytes/char)
// Target character count: ~10,000 chars (English: ~10 KB, Telugu/Kannada: ~30 KB)
const MAX_CHUNK_BYTE_SIZE = 30 * 1024; // 30 KiB

function getUtf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).byteLength;
}

function validateChunkSize(text: string): void {
  const byteLength = getUtf8ByteLength(text);
  if (byteLength > MAX_CHUNK_BYTE_SIZE) {
    throw new Error(
      `Chunk exceeds maximum UTF-8 byte size: ${byteLength} bytes > ${MAX_CHUNK_BYTE_SIZE} bytes (30 KiB)`,
    );
  }
}

// Atomically mark document processing as completed
// Should only be called after all text chunks are persisted
export const markDocumentProcessingCompleted = mutation({
  args: {
    documentId: v.id("documents"),
    processingAttempt: v.number(),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    if (document.processingStatus !== "processing") {
      throw new Error(
        `Document must be in "processing" status to mark as completed (current: ${document.processingStatus})`,
      );
    }

    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }
    await checkDocumentWriteAccess(
      ctx,
      document.projectId,
      currentUser,
      accessLevel,
    );

    // Stale worker protection: verify processing attempt matches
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

    // Verify all expected chunks are persisted (verify by documentId, version, and processingAttempt)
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

      // Verify chunk indexes are contiguous starting from 0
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

      // Verify all chunks belong to current attempt (stale worker protection)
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

// Retry a failed document for processing
// Increments processingAttempt to ensure monotonically increasing attempt IDs
export const retryDocumentProcessing = mutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    if (document.processingStatus !== "failed") {
      throw new Error('Only documents with "failed" status can be retried');
    }

    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    await checkDocumentWriteAccess(
      ctx,
      document.projectId,
      currentUser,
      accessLevel,
    );

    // Increment processingAttempt for retry - ensures monotonically increasing IDs
    // This prevents stale workers from earlier attempts from writing to newer attempts
    const newAttempt = (document.processingAttempt ?? 0) + 1;

    await ctx.db.patch(args.documentId, {
      processingStatus: "pending",
      processingAttempt: newAttempt,
      processingError: undefined,
      processingLeaseExpiresAt: undefined,
      entityExtractionStatus: "pending",
      totalChunks: undefined,
      updatedAt: Date.now(),
    });

    await ctx.scheduler.runAfter(
      0,
      internal.document_processing_worker.processDocumentExtraction,
      { documentId: args.documentId },
    );

    return {
      success: true,
      documentId: args.documentId,
      processingAttempt: newAttempt,
    };
  },
});

// Get available document for processing (for worker polling)
// Returns the next pending document in the project
export const getNextPendingDocument = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (
      currentUser.role !== "admin" &&
      currentUser.role !== "project_manager"
    ) {
      throw new Error("Unauthorized: Document worker access required");
    }

    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    const document = await ctx.db
      .query("documents")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .filter((q: any) => q.eq(q.field("processingStatus"), "pending"))
      .limit(1)
      .first();

    return document;
  },
});

export const getAbandonedDocuments = query({
  args: {
    projectId: v.id("projects"),
    timeoutMinutes: v.number(),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (
      currentUser.role !== "admin" &&
      currentUser.role !== "project_manager"
    ) {
      throw new Error("Unauthorized: Document worker access required");
    }
    if (!Number.isFinite(args.timeoutMinutes) || args.timeoutMinutes < 1) {
      throw new Error("Timeout must be at least one minute");
    }

    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    const now = Date.now();
    const staleBefore = now - args.timeoutMinutes * 60 * 1000;
    const documents = await ctx.db
      .query("documents")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .filter((q: any) => q.eq(q.field("processingStatus"), "processing"))
      .collect();

    return documents.filter((document: any) =>
      document.processingLeaseExpiresAt !== undefined
        ? document.processingLeaseExpiresAt <= now
        : document.updatedAt <= staleBefore,
    );
  },
});

export const renewProcessingLease = mutation({
  args: {
    documentId: v.id("documents"),
    processingAttempt: v.number(),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const document = await ctx.db.get(args.documentId);
    if (!document) throw new Error("Document not found");
    if (
      document.processingStatus !== "processing" ||
      document.processingAttempt !== args.processingAttempt
    ) {
      throw new Error(
        `Stale worker detected: attempt ${args.processingAttempt} cannot renew document ${args.documentId}`,
      );
    }

    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }
    await checkDocumentWriteAccess(
      ctx,
      document.projectId,
      currentUser,
      accessLevel,
    );

    const leaseExpiresAt = Date.now() + 5 * 60 * 1000;
    await ctx.db.patch(args.documentId, {
      processingLeaseExpiresAt: leaseExpiresAt,
      updatedAt: Date.now(),
    });
    return { success: true, leaseExpiresAt };
  },
});

// ============================================================
// Extracted Text Storage - Chunk Persistence
// ============================================================

// Persist extracted text chunk with deduplication and stale worker protection
// Uses documentId + chunkIndex + documentVersion as natural key for idempotency
// Includes processingAttempt to prevent stale workers from writing to newer attempts
export const storeDocumentTextChunk = mutation({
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
    // Processing attempt must match document's current attempt (stale worker protection)
    processingAttempt: v.number(),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }
    await checkDocumentWriteAccess(
      ctx,
      document.projectId,
      currentUser,
      accessLevel,
    );

    if (document.processingStatus !== "processing") {
      throw new Error(
        'Document must be in "processing" status to store extracted text',
      );
    }

    // Stale worker protection: reject if processing attempt doesn't match
    if (document.processingAttempt !== args.processingAttempt) {
      throw new Error(
        `Stale processing attempt: document is at attempt ${document.processingAttempt}, request was for attempt ${args.processingAttempt}`,
      );
    }

    // Validate chunk UTF-8 byte size (max 30 KiB for Telugu/Kannada safety)
    validateChunkSize(args.text);

    // Check for existing chunk (idempotency - query by documentId, version, attempt, and chunkIndex)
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
      // Chunk already exists - update it (idempotent)
      await ctx.db.patch(existingChunk._id, {
        text: args.text,
        extractionMethod: args.extractionMethod,
        extractedAt: Date.now(),
      });
      return { success: true, chunkId: existingChunk._id, updated: true };
    }

    // Create new chunk - includes processingAttempt for isolation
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

// Get all text chunks for a document version (reconstructs full text)
// Optionally filters by processingAttempt for isolation
export const getDocumentTextChunks = query({
  args: {
    documentId: v.id("documents"),
    documentVersion: v.optional(v.number()),
    processingAttempt: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    const version = args.documentVersion ?? document.version;
    const attempt = args.processingAttempt ?? document.processingAttempt;

    const chunks = await ctx.db
      .query("document_texts")
      .withIndex("by_document_version", (q: any) =>
        q
          .eq("documentId", args.documentId)
          .eq("documentVersion", version)
          .eq("processingAttempt", attempt),
      )
      .order("asc", (q: any) => q.field("chunkIndex"))
      .collect();

    return chunks;
  },
});

// Get reconstructed full text for a document (chunks concatenated)
export const getDocumentExtractedText = query({
  args: {
    documentId: v.id("documents"),
    documentVersion: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    const version = args.documentVersion ?? document.version;

    const chunks = await ctx.db
      .query("document_texts")
      .withIndex("by_document_version", (q: any) =>
        q.eq("documentId", args.documentId).eq("documentVersion", version),
      )
      .order("asc", (q: any) => q.field("chunkIndex"))
      .collect();

    const fullText = chunks.map((c: any) => c.text).join("\n");

    return {
      documentId: args.documentId,
      version,
      chunkCount: chunks.length,
      totalText: fullText,
    };
  },
});

// Get chunk count for a document version
export const getDocumentTextChunkCount = query({
  args: {
    documentId: v.id("documents"),
    documentVersion: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    const version = args.documentVersion ?? document.version;

    const chunks = await ctx.db
      .query("document_texts")
      .withIndex("by_document_version", (q: any) =>
        q.eq("documentId", args.documentId).eq("documentVersion", version),
      )
      .collect();
    const count = chunks.length;

    return { documentId: args.documentId, version, chunkCount: count };
  },
});

// ============================================================
// Entity Extraction HTTP Endpoint
// ============================================================

/**
 * HTTP endpoint for entity extraction from document text chunks.
 * Can be called by document processing workers to extract entities
 * and populate the Knowledge Graph.
 *
 * Requires authentication - the caller must have project access.
 *
 * POST /api/documents/{documentId}/extract-entities
 * Body: { minConfidence?: number }
 */
export const extractEntitiesHandler = httpAction(
  async (ctx: any, request: Request) => {
    const url = new URL(request.url);
    const documentId = url.pathname.split("/").pop();

    if (!documentId) {
      return new Response(
        JSON.stringify({ error: "Document ID required in path" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Authentication check - require valid session
    const user = await checkUserAuthorized(ctx);
    if (!user) {
      return new Response(
        JSON.stringify({ error: "Authentication required" }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Verify user has project access via the document
    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), documentId))
      .first();

    if (!document) {
      return new Response(JSON.stringify({ error: "Document not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const accessLevel = await checkProjectAccess(ctx, document.projectId, user);
    if (accessLevel === "none") {
      return new Response(
        JSON.stringify({ error: "Unauthorized: Project access required" }),
        {
          status: 403,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
    try {
      await checkDocumentWriteAccess(
        ctx,
        document.projectId,
        user,
        accessLevel,
      );
    } catch (error) {
      return new Response(
        JSON.stringify({
          error: error instanceof Error ? error.message : "Unauthorized",
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      );
    }

    try {
      const result = await ctx.runMutation(
        internal.document_kb_integration.extractEntitiesFromDocumentInternal,
        {
          documentId: documentId as any,
        },
      );

      if (!result.success) {
        return new Response(JSON.stringify(result), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (e) {
      const message = (e as Error).message;
      const status = message.includes("Unauthorized")
        ? 401
        : message.includes("not found")
          ? 404
          : message.includes("for entity extraction")
            ? 400
            : 500;

      return new Response(JSON.stringify({ error: message }), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    }
  },
);

// Officials with document write access change who can see a document.
export const setDocumentVisibility = mutation({
  args: {
    documentId: v.id("documents"),
    visibility: documentVisibilityValidator,
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const document = await ctx.db.get(args.documentId);
    if (!document) throw new Error("Document not found");
    const accessLevel = await checkProjectAccess(
      ctx,
      document.projectId,
      currentUser,
    );
    if (accessLevel === "none" && currentUser.role !== "admin") {
      throw new Error("Unauthorized: Project access required");
    }
    await checkDocumentWriteAccess(
      ctx,
      document.projectId,
      currentUser,
      accessLevel,
    );
    await ctx.db.patch(args.documentId, {
      visibility: args.visibility,
      updatedAt: Date.now(),
    });
    return { success: true };
  },
});

// Public documents of a Published project. Internal documents never appear here.
export const listPublicProjectDocuments = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx: any, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || project.publicationStatus !== "published") return [];
    const docs = await ctx.db
      .query("documents")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();
    return docs
      .filter(
        (d: any) => d.visibility === "public" && d.uploadStatus === "completed",
      )
      .map((d: any) => ({
        _id: d._id,
        fileName: d.fileName,
        documentType: d.documentType,
        mimeType: d.mimeType,
        fileSize: d.fileSize,
        uploadedAt: d.uploadedAt,
      }));
  },
});

// Download link for a public document. Requires a signed-in, active user.
export const getPublicDocumentUrl = query({
  args: { documentId: v.id("documents") },
  handler: async (ctx: any, args) => {
    await checkUserAuthorized(ctx);
    const document = await ctx.db.get(args.documentId);
    if (!document || document.visibility !== "public") {
      throw new Error("Document not available");
    }
    const project = await ctx.db.get(document.projectId);
    if (!project || project.publicationStatus !== "published") {
      throw new Error("Document not available");
    }
    const downloadUrl = await ctx.storage.getUrl(document.storageId);
    if (!downloadUrl) throw new Error("Document storage URL is unavailable");
    return { downloadUrl, fileName: document.fileName };
  },
});

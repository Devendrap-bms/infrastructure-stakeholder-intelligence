import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { citizenAlias } from "./access";
import { authComponent } from "./auth";
import { buildUnifiedDedupKey } from "./riskInternal";

// Get current application user from Better Auth
type AppUser = {
  authId: string;
  name: string;
  email: string;
  role: "admin" | "department_admin" | "project_manager" | "analyst" | "citizen";
  verificationStatus: "unverified" | "verified";
  isBlocked: boolean;
  registrationCompleted: boolean;
  createdAt: number;
  departmentId?: string;
};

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
  if (!user.registrationCompleted) throw new Error("Profile completion required");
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

  if (project.ownerId === currentUser.authId) return "owner";

  // Use any to avoid type inference issues with chained eq calls
  const membership = (await db
    .query("project_members")
    .withIndex("project_user", (q: any) =>
      q.eq("projectId", projectId).eq("userId", currentUser.authId),
    )
    .first()) as any;

  return membership ? "member" : "none";
}

async function requireHumanReviewScope(
  ctx: any,
  projectId: string,
  currentUser: AppUser,
): Promise<void> {
  if (
    currentUser.role !== "analyst" &&
    currentUser.role !== "admin"
  ) {
    throw new Error(
      "Unauthorized: Analyst or admin role required for human review",
    );
  }
  const project = await ctx.db.get(projectId);
  if (!project) throw new Error("Project not found");
  if (currentUser.role === "admin") return;
  if (
    project.departmentId &&
    currentUser.departmentId !== project.departmentId
  ) {
    throw new Error("Unauthorized: Cross-department review is not allowed");
  }
}

// Submit citizen feedback for a project
export const submitFeedback = mutation({
  args: {
    projectId: v.id("projects"),
    content: v.string(),
    language: v.union(
      v.literal("en"),
      v.literal("te"),
      v.literal("te-Latn"),
      v.literal("kn"),
      v.literal("kn-Latn"),
    ),
    source: v.union(v.literal("web"), v.literal("mobile"), v.literal("api")),
    submissionKey: v.optional(v.string()),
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

    // Validate content length
    const MAX_CONTENT_LENGTH = 10000; // 10k characters max
    if (args.content.length > MAX_CONTENT_LENGTH) {
      throw new Error(
        `Feedback content exceeds maximum length (${MAX_CONTENT_LENGTH} characters)`,
      );
    }

    const now = Date.now();
    if (args.submissionKey) {
      const existing = await ctx.db
        .query("citizen_feedback")
        .withIndex("by_submission_key", (q: any) =>
          q.eq("submissionKey", args.submissionKey),
        )
        .first();
      if (existing) {
        return { feedbackId: existing._id, duplicate: true };
      }
    }

    const feedbackId = await ctx.db.insert("citizen_feedback", {
      projectId: args.projectId,
      submissionKey: args.submissionKey,
      content: args.content, // Original text preserved exactly
      language: args.language,
      source: args.source,
      submittedBy: currentUser.authId,
      submittedAt: now,
      processingStatus: "pending",
      classificationStatus: "pending",
      entitiesStatus: "pending",
      humanReviewStatus: "pending",
      reviewHistory: [],
      verificationStatus: "unverified",
      // Category, confidence, entities remain undefined until ML processes
    });

    await ctx.scheduler.runAfter(
      0,
      internal.citizen_feedback.classifyFeedback,
      { feedbackId },
    );

    return { feedbackId };
  },
});

// Submit anonymous citizen feedback on a published project (public - no auth)
// Spec §2.5, §7, §8: citizens submit feedback without login on published projects
export const submitPublicFeedback = mutation({
  args: {
    projectId: v.id("projects"),
    content: v.string(),
    language: v.union(
      v.literal("en"),
      v.literal("te"),
      v.literal("te-Latn"),
      v.literal("kn"),
      v.literal("kn-Latn"),
    ),
    source: v.union(v.literal("web"), v.literal("mobile"), v.literal("api")),
    submissionKey: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    // Validate project exists and is published
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    if (project.publicationStatus !== "published") {
      throw new Error("Feedback can only be submitted on published projects");
    }

    // Validate content length
    const MAX_CONTENT_LENGTH = 10000; // 10k characters max
    if (args.content.length === 0) {
      throw new Error("Feedback content is required");
    }
    if (args.content.length > MAX_CONTENT_LENGTH) {
      throw new Error(
        `Feedback content exceeds maximum length (${MAX_CONTENT_LENGTH} characters)`,
      );
    }

    const now = Date.now();
    if (args.submissionKey) {
      const existing = await ctx.db
        .query("citizen_feedback")
        .withIndex("by_submission_key", (q: any) =>
          q.eq("submissionKey", args.submissionKey),
        )
        .first();
      if (existing) {
        return { feedbackId: existing._id, duplicate: true };
      }
    }

    const feedbackId = await ctx.db.insert("citizen_feedback", {
      projectId: args.projectId,
      submissionKey: args.submissionKey,
      content: args.content, // Original text preserved exactly
      language: args.language,
      source: args.source,
      submittedBy: undefined, // Anonymous submission
      submittedAt: now,
      processingStatus: "pending",
      classificationStatus: "pending",
      entitiesStatus: "pending",
      humanReviewStatus: "pending",
      reviewHistory: [],
      verificationStatus: "unverified",
      // Category, confidence, entities remain undefined until ML processes
    });

    await ctx.scheduler.runAfter(
      0,
      internal.citizen_feedback.classifyFeedback,
      { feedbackId },
    );

    return { feedbackId };
  },
});

// Get citizen feedback by ID (with access check)
export const getFeedback = query({
  args: { feedbackId: v.id("citizen_feedback") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const feedback = await ctx.db
      .query("citizen_feedback")
      .filter((q: any) => q.eq(q.field("_id"), args.feedbackId))
      .first();

    if (!feedback) throw new Error("Feedback not found");

    // Check project access
    const accessLevel = await checkProjectAccess(
      ctx,
      feedback.projectId,
      currentUser,
    );

    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    return officialFeedbackView(feedback);
  },
});

// Officials never receive the real submitter id. They see a per-project pseudonym.
function officialFeedbackView(feedback: any) {
  const { submittedBy, ...rest } = feedback;
  return {
    ...rest,
    citizenAlias: citizenAlias(feedback.projectId, submittedBy),
  };
}

// Six-step status shown to citizens, derived from internal processing state.
// This never reveals a classifier result or an official decision.
function citizenFacingStatus(feedback: any): string {
  if (feedback.resolutionStatus === "closed") return "closed";
  if (feedback.resolutionStatus === "addressed") return "addressed";
  if (feedback.humanReviewStatus === "reviewed") return "reviewed";
  if (
    feedback.humanReviewStatus === "flagged" ||
    feedback.processingStatus === "processing"
  ) {
    return "under_review";
  }
  if (feedback.classificationStatus === "completed") return "classified";
  return "submitted";
}

function publicCitizenFeedbackStatus(feedback: any) {
  return {
    _id: feedback._id,
    projectId: feedback.projectId,
    content: feedback.content,
    language: feedback.language,
    detectedLanguage: feedback.detectedLanguage,
    detectedScript: feedback.detectedScript,
    source: feedback.source,
    submittedAt: feedback.submittedAt,
    processingStatus: feedback.processingStatus,
    classificationStatus: feedback.classificationStatus,
    entitiesStatus: feedback.entitiesStatus,
    humanReviewStatus: feedback.humanReviewStatus,
    citizenCategory: feedback.citizenCategory,
    resolutionStatus: feedback.resolutionStatus,
    citizenStatus: citizenFacingStatus(feedback),
  };
}

export const getMyFeedbackStatus = query({
  args: { feedbackId: v.id("citizen_feedback") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const feedback = await ctx.db.get(args.feedbackId);
    if (!feedback) throw new Error("Feedback not found");
    if (feedback.submittedBy !== currentUser.authId) {
      throw new Error("Unauthorized: Feedback belongs to another citizen");
    }
    const project = await ctx.db.get(feedback.projectId);
    return {
      ...publicCitizenFeedbackStatus(feedback),
      projectName: project?.name ?? "Unavailable project",
    };
  },
});

export const listMyFeedback = query({
  args: {
    projectId: v.optional(v.id("projects")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    let feedback = await ctx.db
      .query("citizen_feedback")
      .withIndex("by_submitter", (q: any) =>
        q.eq("submittedBy", currentUser.authId),
      )
      .collect();
    if (args.projectId) {
      feedback = feedback.filter(
        (item: any) => item.projectId === args.projectId,
      );
    }
    feedback.sort(
      (a: any, b: any) => (b.submittedAt ?? 0) - (a.submittedAt ?? 0),
    );
    if (args.limit !== undefined) {
      if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 100) {
        throw new Error("Limit must be an integer between 1 and 100");
      }
      feedback = feedback.slice(0, args.limit);
    }
    const names = new Map<string, string>();
    const result: any[] = [];
    for (const item of feedback) {
      if (!names.has(item.projectId)) {
        const project = await ctx.db.get(item.projectId);
        names.set(item.projectId, project?.name ?? "Unavailable project");
      }
      result.push({
        ...publicCitizenFeedbackStatus(item),
        projectName: names.get(item.projectId),
      });
    }
    return result;
  },
});

// List all feedback for a project
export const listProjectFeedback = query({
  args: {
    projectId: v.id("projects"),
    limit: v.optional(v.number()),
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

    let feedback = await ctx.db
      .query("citizen_feedback")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    // Apply limit
    if (args.limit !== undefined) {
      feedback = feedback.slice(0, args.limit);
    }

    return feedback.map(officialFeedbackView);
  },
});

// Update processing status for feedback
export const updateProcessingStatus = mutation({
  args: {
    feedbackId: v.id("citizen_feedback"),
    processingStatus: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("completed"),
      v.literal("failed"),
    ),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const feedback = await ctx.db
      .query("citizen_feedback")
      .filter((q: any) => q.eq(q.field("_id"), args.feedbackId))
      .first();

    if (!feedback) throw new Error("Feedback not found");
    const accessLevel = await checkProjectAccess(
      ctx,
      feedback.projectId,
      currentUser,
    );

    // Only owner can update processing status
    if (accessLevel !== "owner") {
      throw new Error(
        "Unauthorized: Project owner access required for status updates",
      );
    }

    await ctx.db.patch(args.feedbackId, {
      processingStatus: args.processingStatus,
    });

    return { success: true };
  },
});

// Add ML classification results (called by ML service integration)
// RESTRICTED to project owner until trusted ML service authentication is implemented
export const addClassificationResults = mutation({
  args: {
    feedbackId: v.id("citizen_feedback"),
    category: v.union(
      v.literal("environmental"),
      v.literal("social"),
      v.literal("technical"),
      v.literal("financial"),
      v.literal("legal"),
      v.literal("unclassified"),
    ),
    confidence: v.number(),
    entities: v.object({
      locations: v.optional(v.array(v.string())),
      stakeholders: v.optional(v.array(v.string())),
      infrastructureTypes: v.optional(v.array(v.string())),
      dates: v.optional(v.array(v.string())),
    }),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const feedback = await ctx.db
      .query("citizen_feedback")
      .filter((q: any) => q.eq(q.field("_id"), args.feedbackId))
      .first();

    if (!feedback) throw new Error("Feedback not found");
    const accessLevel = await checkProjectAccess(
      ctx,
      feedback.projectId,
      currentUser,
    );
    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    // RESTRICTED to owner only until trusted ML-service authentication is implemented
    if (accessLevel !== "owner") {
      throw new Error(
        "Unauthorized: Project owner access required for classification results",
      );
    }

    // Validate confidence is between 0 and 1
    if (args.confidence < 0 || args.confidence > 1) {
      throw new Error("Confidence must be between 0 and 1");
    }

    await ctx.db.patch(args.feedbackId, {
      category: args.category,
      confidence: args.confidence,
      entities: args.entities,
      classificationStatus: "completed",
      entitiesStatus: "completed",
      processingStatus: "completed",
    });

    return { success: true };
  },
});

// Update human review status
export const updateReviewStatus = mutation({
  args: {
    feedbackId: v.id("citizen_feedback"),
    status: v.union(
      v.literal("pending"),
      v.literal("reviewed"),
      v.literal("flagged"),
    ),
    notes: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const feedback = await ctx.db
      .query("citizen_feedback")
      .filter((q: any) => q.eq(q.field("_id"), args.feedbackId))
      .first();

    if (!feedback) throw new Error("Feedback not found");
    await requireHumanReviewScope(ctx, feedback.projectId, currentUser);

    if (
      feedback.humanReviewStatus !== "pending" &&
      args.status !== "pending"
    ) {
      throw new Error("Human review is already finalized");
    }
    if (
      args.status !== "pending" &&
      (!args.notes || args.notes.trim().length === 0)
    ) {
      throw new Error("Human review reason is required");
    }

    // Add to review history before updating status
    const newReviewEntry = {
      reviewedBy: currentUser.authId,
      reviewedAt: Date.now(),
      status: args.status,
      notes: args.notes,
    };

    const updatedHistory = [...(feedback.reviewHistory || []), newReviewEntry];

    await ctx.db.patch(args.feedbackId, {
      humanReviewStatus: args.status,
      reviewHistory: updatedHistory,
    });

    return { success: true };
  },
});

export const submitHumanReview = mutation({
  args: {
    feedbackId: v.id("citizen_feedback"),
    decision: v.union(
      v.literal("accepted"),
      v.literal("corrected"),
      v.literal("rejected"),
    ),
    finalCategory: v.optional(
      v.union(
        v.literal("environmental"),
        v.literal("social"),
        v.literal("technical"),
        v.literal("financial"),
        v.literal("legal"),
        v.literal("unclassified"),
      ),
    ),
    finalEntities: v.optional(
      v.object({
        locations: v.optional(v.array(v.string())),
        stakeholders: v.optional(v.array(v.string())),
        infrastructureTypes: v.optional(v.array(v.string())),
        dates: v.optional(v.array(v.string())),
      }),
    ),
    reason: v.string(),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (
      args.reason.trim().length === 0 &&
      args.decision !== "accepted"
    ) {
      throw new Error("Human review correction/rejection reason is required");
    }
    if (
      args.decision !== "rejected" &&
      args.decision === "corrected" &&
      !args.finalCategory
    ) {
      throw new Error("Corrected classification category is required");
    }

    const feedback = await ctx.db.get(args.feedbackId);
    if (!feedback) throw new Error("Feedback not found");
    await requireHumanReviewScope(ctx, feedback.projectId, currentUser);

    if (feedback.humanReviewStatus !== "pending") {
      const existing = await ctx.db
        .query("human_review_records")
        .withIndex("by_feedback", (q: any) =>
          q.eq("feedbackId", args.feedbackId),
        )
        .first();
      return {
        reviewId: existing?._id,
        duplicate: true,
      };
    }

    const mlResult = await ctx.db
      .query("ml_classification_results")
      .withIndex("by_feedback_id", (q: any) =>
        q.eq("feedbackId", args.feedbackId),
      )
      .first();

    const finalCategory =
      args.finalCategory ?? feedback.category ?? "unclassified";
    const finalEntities =
      args.finalEntities ?? feedback.entities;

    const reviewId = await ctx.db.insert("human_review_records", {
      feedbackId: args.feedbackId,
      projectId: feedback.projectId,
      reviewerId: currentUser.authId,
      originalCategory: feedback.category,
      originalConfidence: feedback.confidence,
      originalEntities: feedback.entities,
      modelMethod: mlResult?.method,
      modelVersion: mlResult ? "local-keyword-or-trained-model-contract-v1" : undefined,
      finalCategory:
        args.decision === "rejected" ? undefined : finalCategory,
      finalEntities:
        args.decision === "rejected" ? undefined : finalEntities,
      decision: args.decision,
      reason: args.reason.trim(),
      reviewedAt: Date.now(),
      datasetEligible: false,
    });

    await ctx.db.patch(args.feedbackId, {
      humanReviewStatus:
        args.decision === "rejected" ? "flagged" : "reviewed",
      reviewHistory: [
        ...(feedback.reviewHistory ?? []),
        {
          reviewedBy: currentUser.authId,
          reviewedAt: Date.now(),
          status:
            args.decision === "rejected" ? "flagged" : "reviewed",
          notes: args.reason.trim(),
        },
      ],
    });

    return { reviewId, duplicate: false };
  },
});

export const approveHumanReviewedDatasetExample = mutation({
  args: {
    reviewId: v.id("human_review_records"),
    licenceStatus: v.union(
      v.literal("approved"),
      v.literal("restricted"),
      v.literal("pending"),
    ),
    consentStatus: v.union(
      v.literal("approved"),
      v.literal("restricted"),
      v.literal("pending"),
    ),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const review = await ctx.db.get(args.reviewId);
    if (!review) throw new Error("Human review record not found");
    await requireHumanReviewScope(ctx, review.projectId, currentUser);

    if (review.decision === "rejected") {
      throw new Error("Rejected examples cannot enter the verified dataset");
    }
    if (!review.finalCategory) {
      throw new Error("Accepted example has no final category");
    }

    const existing = await ctx.db
      .query("verified_dataset_examples")
      .withIndex("by_human_review", (q: any) =>
        q.eq("humanReviewId", args.reviewId),
      )
      .first();
    if (existing) return { exampleId: existing._id, duplicate: true };

    const feedback = await ctx.db.get(review.feedbackId);
    if (!feedback) throw new Error("Source feedback not found");

    const exampleId = await ctx.db.insert("verified_dataset_examples", {
      humanReviewId: args.reviewId,
      feedbackId: review.feedbackId,
      projectId: review.projectId,
      originalText: feedback.content,
      declaredLanguage: feedback.language,
      detectedLanguage: feedback.detectedLanguage,
      detectedScript: feedback.detectedScript,
      finalCategory: review.finalCategory,
      finalEntities: review.finalEntities,
      reviewerId: review.reviewerId,
      licenceStatus: args.licenceStatus,
      consentStatus: args.consentStatus,
      createdAt: Date.now(),
    });

    await ctx.db.patch(args.reviewId, {
      datasetEligible:
        args.licenceStatus === "approved" &&
        args.consentStatus === "approved",
    });

    return { exampleId, duplicate: false };
  },
});

export const exportApprovedDatasetExamples = mutation({
  args: {
    projectId: v.optional(v.id("projects")),
    limit: v.optional(v.number()),
    exportKey: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (
      currentUser.role !== "admin" &&
      currentUser.role !== "analyst"
    ) {
      throw new Error("Unauthorized: Dataset export requires official review access");
    }

    if (args.exportKey) {
      const existing = await ctx.db
        .query("dataset_export_history")
        .withIndex("by_export_key", (q: any) =>
          q.eq("exportKey", args.exportKey),
        )
        .first();
      if (existing) {
        return {
          exportId: existing._id,
          duplicate: true,
          examples: [],
        };
      }
    }

    let examples = await ctx.db.query("verified_dataset_examples").collect();
    examples = examples.filter(
      (example: any) =>
        example.licenceStatus === "approved" &&
        example.consentStatus === "approved",
    );
    if (args.projectId) {
      if (currentUser.role !== "admin") {
        await requireHumanReviewScope(
          ctx,
          args.projectId,
          currentUser,
        );
      }
      examples = examples.filter(
        (example: any) => example.projectId === args.projectId,
      );
    }
    if (args.limit !== undefined) {
      if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 1000) {
        throw new Error("Export limit must be an integer between 1 and 1000");
      }
      examples = examples.slice(0, args.limit);
    }

    const exportId = await ctx.db.insert("dataset_export_history", {
      projectId: args.projectId,
      exportKey: args.exportKey,
      exportedBy: currentUser.authId,
      exportedAt: Date.now(),
      exampleCount: examples.length,
      feedbackIds: examples.map((example: any) => example.feedbackId),
      format: "jsonl",
      exportStatus: "prepared",
    });

    return {
      exportId,
      duplicate: false,
      examples,
    };
  },
});

// Delete feedback (only owner, with content preservation in history)
export const deleteFeedback = mutation({
  args: { feedbackId: v.id("citizen_feedback") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const feedback = await ctx.db
      .query("citizen_feedback")
      .filter((q: any) => q.eq(q.field("_id"), args.feedbackId))
      .first();

    if (!feedback) throw new Error("Feedback not found");

    // Only owner can delete
    const accessLevel = await checkProjectAccess(
      ctx,
      feedback.projectId,
      currentUser,
    );
    if (accessLevel !== "owner") {
      throw new Error("Unauthorized: Project owner access required");
    }

    // Archive content to history before deletion
    await ctx.db.insert("feedback_archive", {
      originalFeedbackId: feedback._id,
      content: feedback.content,
      language: feedback.language,
      source: feedback.source,
      archivedAt: Date.now(),
      archivedBy: currentUser.authId,
      projectDeleted: true,
    });

    // Delete feedback record
    await ctx.db.delete(args.feedbackId);

    return { success: true };
  },
});

// Trigger classification for a piece of feedback via Convex-to-ML integration
// This function calls the ML service /classify endpoint and writes back results
interface ClassificationResponse {
  status: string;
  feedbackId: string;
  category?: string;
  confidence?: number;
  method?: string;
  isModelReady?: boolean;
  duplicate?: boolean;
}

// Classification failure details for diagnostic logging (no sensitive data)
interface ClassificationFailure {
  stage: "config" | "detect_request" | "detect_response" | "classify_request" | "classify_response" | "extract_request" | "extract_response" | "writeback";
  errorType: "missing_config" | "timeout" | "connection_error" | "http_error" | "malformed_response" | "auth_failure" | "unexpected_error";
  httpStatus?: number;
  message: string;
  retryable: boolean;
}

// Validate ML service URL format
function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

// Create a fetch with timeout using AbortController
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

async function fetchWithRetry(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {},
  maxAttempts = 3,
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchWithTimeout(url, options);
      if (
        (response.status === 429 || response.status >= 500) &&
        attempt < maxAttempts
      ) {
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts) throw error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("ML service request exhausted retries");
}

// Classify a single feedback item with resilient connection handling
async function classifySingleFeedback(
  ctx: any,
  feedbackId: string,
  feedback: any,
): Promise<ClassificationResponse> {
  // Get ML service URL from environment
  const ML_SERVICE_URL = process.env.ML_SERVICE_URL;
  const ML_SERVICE_API_KEY = process.env.ML_SERVICE_API_KEY;

  // Stage 1: Configuration validation
  if (!ML_SERVICE_URL) {
    const failure: ClassificationFailure = {
      stage: "config",
      errorType: "missing_config",
      message: "ML_SERVICE_URL not configured",
      retryable: false,
    };
    console.error("Classification failed - config:", JSON.stringify(failure));
    throw new Error("ML_SERVICE_URL not configured");
  }

  if (!ML_SERVICE_API_KEY) {
    const failure: ClassificationFailure = {
      stage: "config",
      errorType: "missing_config",
      message: "ML_SERVICE_API_KEY not configured",
      retryable: false,
    };
    console.error("Classification failed - config:", JSON.stringify(failure));
    throw new Error("ML_SERVICE_API_KEY not configured");
  }

  if (!isValidUrl(ML_SERVICE_URL)) {
    const failure: ClassificationFailure = {
      stage: "config",
      errorType: "missing_config",
      message: "ML_SERVICE_URL is not a valid HTTP/HTTPS URL",
      retryable: false,
    };
    console.error("Classification failed - config:", JSON.stringify(failure));
    throw new Error("ML_SERVICE_URL is invalid");
  }

  type Category = "environmental" | "social" | "technical" | "financial" | "legal" | "unclassified";
  type ClassificationResult = {
    category: Category;
    confidence: number;
    method: string;
    isModelReady: boolean;
  };

  // Stage 2: Detect and persist language/script metadata
  let detectResponse: Response;
  try {
    detectResponse = await fetchWithRetry(`${ML_SERVICE_URL}/detect-language`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ML_SERVICE_API_KEY}`,
      },
      body: JSON.stringify({ text: feedback.content }),
      timeoutMs: 30000,
    });
  } catch (error) {
    throw new Error(
      `ML service language detection failed: ${
        error instanceof Error ? error.message : "Connection failed"
      }`,
    );
  }

  if (!detectResponse.ok) {
    throw new Error(
      `ML service language detection error: ${detectResponse.status}`,
    );
  }

  let detectedLanguage: {
    language?: string;
    confidence?: number;
    script?: string;
  };
  try {
    detectedLanguage = await detectResponse.json();
  } catch {
    throw new Error("ML service returned invalid language detection JSON");
  }

  const supportedDetectedLanguages = ["en", "te", "te-Latn", "kn", "kn-Latn"];
  if (
    typeof detectedLanguage.language !== "string" ||
    !supportedDetectedLanguages.includes(detectedLanguage.language) ||
    typeof detectedLanguage.script !== "string"
  ) {
    throw new Error("ML service returned malformed language detection");
  }

  await ctx.runMutation(
    internal.citizen_feedback.setProcessingMetadata,
    {
      feedbackId: feedbackId as Id<"citizen_feedback">,
      detectedLanguage: detectedLanguage.language as
        | "en"
        | "te"
        | "te-Latn"
        | "kn"
        | "kn-Latn",
      detectedScript: detectedLanguage.script,
    },
  );

  // Stage 3: Call ML service /classify endpoint with timeout
  let classifyResponse: Response;
  try {
    classifyResponse = await fetchWithRetry(`${ML_SERVICE_URL}/classify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ML_SERVICE_API_KEY}`,
      },
      body: JSON.stringify({
        texts: [feedback.content],
        languages: [feedback.language],
      }),
      timeoutMs: 30000, // 30 second timeout for ML inference
    });
  } catch (error) {
    const failure: ClassificationFailure = {
      stage: "classify_request",
      errorType: error instanceof Error && (error as any).code === "TIMEOUT" ? "timeout" : "connection_error",
      message: error instanceof Error ? error.message : "Connection failed",
      retryable: true,
    };
    console.error("Classification failed - classify request:", JSON.stringify(failure));
    throw new Error(`ML service connection failed: ${failure.message}`);
  }

  // Stage 3: Handle classify HTTP response
  if (!classifyResponse.ok) {
    let errorBody: any = {};
    try {
      errorBody = await classifyResponse.json();
    } catch {
      // Ignore JSON parse errors, use status text
    }

    let errorType: ClassificationFailure["errorType"] = "http_error";
    let retryable = true;

    if (classifyResponse.status === 401 || classifyResponse.status === 403) {
      errorType = "auth_failure";
      retryable = false;
    } else if (classifyResponse.status >= 500) {
      errorType = "http_error";
      retryable = true;
    } else if (classifyResponse.status >= 400) {
      errorType = "http_error";
      retryable = false; // Client errors (400, 404, etc.) not retryable
    }

    const failure: ClassificationFailure = {
      stage: "classify_response",
      errorType,
      httpStatus: classifyResponse.status,
      message: `ML service error: ${classifyResponse.status} ${errorBody.error || classifyResponse.statusText}`,
      retryable,
    };
    console.error("Classification failed - classify response:", JSON.stringify(failure));
    throw new Error(failure.message);
  }

  // Stage 4: Parse classify response
  let classificationData: { results?: ClassificationResult[] };
  try {
    classificationData = await classifyResponse.json();
  } catch {
    const failure: ClassificationFailure = {
      stage: "classify_response",
      errorType: "malformed_response",
      message: "ML service returned invalid JSON",
      retryable: true,
    };
    console.error("Classification failed - classify response:", JSON.stringify(failure));
    throw new Error("ML service returned invalid JSON");
  }

  // Extract single result from response
  const result = classificationData.results?.[0];
  if (!result) {
    const failure: ClassificationFailure = {
      stage: "classify_response",
      errorType: "malformed_response",
      message: "ML service returned no classification result",
      retryable: true,
    };
    console.error("Classification failed - classify response:", JSON.stringify(failure));
    throw new Error("ML service returned no classification result");
  }

  // Validate required fields in result
  if (
    typeof result.category !== "string" ||
    typeof result.confidence !== "number" ||
    typeof result.method !== "string" ||
    typeof result.isModelReady !== "boolean"
  ) {
    const failure: ClassificationFailure = {
      stage: "classify_response",
      errorType: "malformed_response",
      message: "ML service returned malformed classification result",
      retryable: true,
    };
    console.error("Classification failed - classify response:", JSON.stringify(failure));
    throw new Error("ML service returned malformed classification result");
  }

  // Stage 5: Extract entities via /extract with timeout
  let extractResponse: Response;
  try {
    extractResponse = await fetchWithRetry(`${ML_SERVICE_URL}/extract`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ML_SERVICE_API_KEY}`,
      },
      body: JSON.stringify({
        texts: [feedback.content],
        languages: [feedback.language],
      }),
      timeoutMs: 30000,
    });
  } catch (error) {
    const failure: ClassificationFailure = {
      stage: "extract_request",
      errorType: error instanceof Error && (error as any).code === "TIMEOUT" ? "timeout" : "connection_error",
      message: error instanceof Error ? error.message : "Connection failed",
      retryable: true,
    };
    console.error("Classification failed - extract request:", JSON.stringify(failure));
    throw new Error(`ML service connection failed: ${failure.message}`);
  }

  // Stage 6: Handle extract HTTP response
  if (!extractResponse.ok) {
    let errorBody: any = {};
    try {
      errorBody = await extractResponse.json();
    } catch {
      // Ignore
    }

    let errorType: ClassificationFailure["errorType"] = "http_error";
    let retryable = true;

    if (extractResponse.status === 401 || extractResponse.status === 403) {
      errorType = "auth_failure";
      retryable = false;
    } else if (extractResponse.status >= 500) {
      retryable = true;
    } else if (extractResponse.status >= 400) {
      retryable = false;
    }

    const failure: ClassificationFailure = {
      stage: "extract_response",
      errorType,
      httpStatus: extractResponse.status,
      message: `ML service extract error: ${extractResponse.status} ${errorBody.error || extractResponse.statusText}`,
      retryable,
    };
    console.error("Classification failed - extract response:", JSON.stringify(failure));
    throw new Error(failure.message);
  }

  // Stage 7: Parse extract response
  let extractData: { results?: any };
  try {
    extractData = await extractResponse.json();
  } catch {
    const failure: ClassificationFailure = {
      stage: "extract_response",
      errorType: "malformed_response",
      message: "ML service extract returned invalid JSON",
      retryable: true,
    };
    console.error("Classification failed - extract response:", JSON.stringify(failure));
    throw new Error("ML service extract returned invalid JSON");
  }

  // /extract returns { results: EntityExtraction[] } - one entry per input text
  const entitiesResult = Array.isArray(extractData.results)
    ? extractData.results[0]
    : undefined;

  // Prepare entities object
  const entities = entitiesResult ? {
    locations: Array.isArray(entitiesResult.locations) ? entitiesResult.locations : [],
    stakeholders: Array.isArray(entitiesResult.stakeholders) ? entitiesResult.stakeholders : [],
    infrastructureTypes: Array.isArray(entitiesResult.infrastructureTypes) ? entitiesResult.infrastructureTypes : [],
    dates: Array.isArray(entitiesResult.dates) ? entitiesResult.dates : [],
  } : undefined;

  // Stage 8: Write classification result back via internal mutation
  let writeResult: any;
  try {
    writeResult = await ctx.runMutation(internal.ml_service.writeClassificationResults, {
      feedbackId,
      category: result.category as Category,
      confidence: result.confidence,
      method: result.method,
      isModelReady: result.isModelReady,
      entities,
    });
  } catch (error) {
    const failure: ClassificationFailure = {
      stage: "writeback",
      errorType: "unexpected_error",
      message: error instanceof Error ? error.message : "Write-back failed",
      retryable: true,
    };
    console.error("Classification failed - writeback:", JSON.stringify(failure));
    throw error; // Re-throw to trigger retry logic
  }

  return {
    status: "success",
    feedbackId,
    category: result.category,
    confidence: result.confidence,
    method: result.method,
    isModelReady: result.isModelReady,
    duplicate: writeResult.duplicate,
  };
}

export const classifyFeedback = internalAction({
  args: {
    feedbackId: v.string(),
  },
  handler: async (ctx: any, args): Promise<ClassificationResponse> => {
    const feedback: any = await ctx.runQuery(
      internal.citizen_feedback.getFeedbackForClassification,
      { feedbackId: args.feedbackId },
    );

    if (!feedback) {
      throw new Error("Feedback not found");
    }

    const existingResult: any = await ctx.runQuery(
      internal.citizen_feedback.getClassificationResultForFeedback,
      { feedbackId: args.feedbackId },
    );

    if (existingResult) {
      return {
        status: "duplicate",
        feedbackId: args.feedbackId,
        category: existingResult.category,
        confidence: existingResult.confidence,
      };
    }

    // Delegate to the classification function with error handling
    return await classifySingleFeedback(ctx, args.feedbackId, feedback);
  },
});

// Citizen Concern Intelligence - Group, categorize, and prioritize citizen feedback

// Get grouped concerns with prioritized ordering
export const getGroupedConcerns = query({
  args: {
    projectId: v.id("projects"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(ctx, args.projectId, currentUser);

    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    // Get completed feedback
    const feedback = await ctx.db
      .query("citizen_feedback")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .filter((q: any) => q.eq(q.field("processingStatus"), "completed"))
      .collect();

    // Group by category
    const byCategory: Record<string, any[]> = {};
    const categories = ["environmental", "social", "technical", "financial", "legal", "unclassified"];

    for (const item of feedback) {
      if (!item.category) continue;
      if (!byCategory[item.category]) {
        byCategory[item.category] = [];
      }
      byCategory[item.category].push(item);
    }

    // Calculate category counts and frequencies
    const categoryCounts: { category: string; count: number }[] = [];
    for (const cat of categories) {
      const items = byCategory[cat] || [];
      if (items.length > 0) {
        categoryCounts.push({ category: cat, count: items.length });
      }
    }

    // Group by entity (locations, stakeholders, infrastructure types)
    const byLocation: Record<string, any[]> = {};
    const byStakeholder: Record<string, any[]> = {};
    const byInfrastructure: Record<string, any[]> = {};

    for (const item of feedback) {
      if (!item.entities) continue;

      const locs = item.entities.locations || [];
      for (const loc of locs) {
        const key = loc.toLowerCase();
        if (!byLocation[key]) byLocation[key] = [];
        byLocation[key].push(item);
      }

      const stakeholders = item.entities.stakeholders || [];
      for (const st of stakeholders) {
        const key = st.toLowerCase();
        if (!byStakeholder[key]) byStakeholder[key] = [];
        byStakeholder[key].push(item);
      }

      const infra = item.entities.infrastructureTypes || [];
      for (const inf of infra) {
        const key = inf.toLowerCase();
        if (!byInfrastructure[key]) byInfrastructure[key] = [];
        byInfrastructure[key].push(item);
      }
    }

    // Identify recurring concerns with frequency
    const recurringConcerns: {
      entityType: "location" | "stakeholder" | "infrastructure";
      entityName: string;
      frequency: number;
      relatedFeedbackIds: string[];
      categories: string[];
    }[] = [];

    // Aggregate from all entity types
    for (const [name, items] of Object.entries(byLocation)) {
      if (items.length >= 1) {
        const cats = [...new Set(items.map((i: any) => i.category).filter(Boolean))] as string[];
        recurringConcerns.push({
          entityType: "location",
          entityName: name,
          frequency: items.length,
          relatedFeedbackIds: items.map((i: any) => i._id),
          categories: cats,
        });
      }
    }

    for (const [name, items] of Object.entries(byStakeholder)) {
      if (items.length >= 1) {
        const cats = [...new Set(items.map((i: any) => i.category).filter(Boolean))] as string[];
        recurringConcerns.push({
          entityType: "stakeholder",
          entityName: name,
          frequency: items.length,
          relatedFeedbackIds: items.map((i: any) => i._id),
          categories: cats,
        });
      }
    }

    for (const [name, items] of Object.entries(byInfrastructure)) {
      if (items.length >= 1) {
        const cats = [...new Set(items.map((i: any) => i.category).filter(Boolean))] as string[];
        recurringConcerns.push({
          entityType: "infrastructure",
          entityName: name,
          frequency: items.length,
          relatedFeedbackIds: items.map((i: any) => i._id),
          categories: cats,
        });
      }
    }

    // Sort by frequency descending for prioritization
    recurringConcerns.sort((a, b) => b.frequency - a.frequency);

    // Build concern summary with prioritization
    const concerns: {
      concernId: string;
      feedbackIds: string[];
      title: string;
      description: string;
      category: string;
      frequency: number;
      confidenceAvg: number;
      entities: {
        locations: string[];
        stakeholders: string[];
        infrastructureTypes: string[];
      };
      priorityScore: number;
      priorityLevel: "high" | "medium" | "low";
      provenance: "CITIZEN_VOICE";
      isUnclassified: boolean;
    }[] = [];

    // Track unique concerns by feedback grouping
    const processedGroups = new Set<string>();

    // Process recurring concerns (highest priority)
    for (const recurring of recurringConcerns) {
      const groupKey = `${recurring.entityType}:${recurring.entityName}`;
      if (processedGroups.has(groupKey)) continue;
      processedGroups.add(groupKey);

      const relatedItems = recurring.relatedFeedbackIds.map((id: string) =>
        feedback.find((f: any) => f._id === id),
      ).filter((f: any) => f !== undefined) as any[];

      if (relatedItems.length === 0) continue;

      const cats = [...new Set(relatedItems.map((i: any) => i.category).filter(Boolean))] as string[];
      const primaryCategory = cats[0] || "unclassified";
      const avgConfidence = relatedItems.reduce((sum: number, i: any) => sum + (i.confidence || 0.3), 0) / relatedItems.length;

      // Priority calculation: frequency × avg confidence × category weight
      const categoryWeights: Record<string, number> = {
        environmental: 1.3,
        social: 1.4,
        technical: 1.2,
        financial: 1.3,
        legal: 1.5,
        unclassified: 1.0,
      };

      const priorityScore = Math.round(recurring.frequency * avgConfidence * (categoryWeights[primaryCategory] || 1.0));
      const priorityLevel = priorityScore >= 4 ? "high" : priorityScore >= 2 ? "medium" : "low";

      const title = primaryCategory === "unclassified"
        ? `Unclassified concern at ${recurring.entityName}`
        : `${primaryCategory.charAt(0).toUpperCase() + primaryCategory.slice(1)} concern at ${recurring.entityName}`;

      const descriptions = relatedItems.map((i: any) => i.content.slice(0, 100));

      concerns.push({
        concernId: `concern_${recurring.entityType}_${recurring.entityName}`,
        feedbackIds: recurring.relatedFeedbackIds,
        title,
        description: descriptions[0] || "",
        category: primaryCategory,
        frequency: recurring.frequency,
        confidenceAvg: Math.round(avgConfidence * 100) / 100,
        entities: {
          locations: primaryCategory === "location" ? [recurring.entityName] : [],
          stakeholders: primaryCategory === "stakeholder" ? [recurring.entityName] : [],
          infrastructureTypes: primaryCategory === "infrastructure" ? [recurring.entityName] : [],
        },
        priorityScore,
        priorityLevel,
        provenance: "CITIZEN_VOICE",
        isUnclassified: primaryCategory === "unclassified",
      });
    }

    // Get unclassified feedback that needs human review
    const unclassifiedItems = feedback.filter((i: any) => !i.category || i.category === "unclassified");

    for (const item of unclassifiedItems) {
      if (processedGroups.has(`unclassified:${(item as any)._id}`)) continue;

      const avgConfidence = item.confidence || 0.3;

      concerns.push({
        concernId: `concern_unclassified_${item._id}`,
        feedbackIds: [item._id],
        title: "Unclassified concern - needs review",
        description: item.content.slice(0, 100),
        category: "unclassified",
        frequency: 1,
        confidenceAvg: avgConfidence,
        entities: item.entities || {
          locations: [],
          stakeholders: [],
          infrastructureTypes: [],
          dates: [],
        },
        priorityScore: 2,
        priorityLevel: "medium",
        provenance: "CITIZEN_VOICE",
        isUnclassified: true,
      });
      processedGroups.add(`unclassified:${item._id}`);
    }

    // Sort by priority score and frequency
    concerns.sort((a, b) => b.priorityScore - a.priorityScore || b.frequency - a.frequency);

    const limited = args.limit ? concerns.slice(0, args.limit) : concerns;

    return {
      projectId: args.projectId,
      totalFeedback: feedback.length,
      totalUnclassified: unclassifiedItems.length,
      totalRecurring: recurringConcerns.length,
      categoryCounts,
      entityGroupings: {
        byLocation: Object.keys(byLocation).map((loc) => ({
          name: loc,
          count: byLocation[loc].length,
          feedbackIds: byLocation[loc].map((i: any) => i._id),
        })),
        byStakeholder: Object.keys(byStakeholder).map((st) => ({
          name: st,
          count: byStakeholder[st].length,
          feedbackIds: byStakeholder[st].map((i: any) => i._id),
        })),
        byInfrastructure: Object.keys(byInfrastructure).map((inf) => ({
          name: inf,
          count: byInfrastructure[inf].length,
          feedbackIds: byInfrastructure[inf].map((i: any) => i._id),
        })),
      },
      recurringConcerns,
      concerns: limited,
    };
  },
});

// Retry classification for feedback that previously failed
// Mirrors retryDocumentProcessing in documents.ts: owner-only, resets status to pending
export const retryClassification = mutation({
  args: { feedbackId: v.id("citizen_feedback") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const feedback = await ctx.db.get(args.feedbackId);
    if (!feedback) throw new Error("Feedback not found");

    const accessLevel = await checkProjectAccess(ctx, feedback.projectId, currentUser);
    if (accessLevel !== "owner") {
      throw new Error("Unauthorized: Project owner access required");
    }

    if (feedback.classificationStatus !== "failed") {
      throw new Error(
        `Classification can only be retried for failed feedback (current status: ${feedback.classificationStatus})`,
      );
    }

    await ctx.db.patch(args.feedbackId, {
      classificationStatus: "pending",
      processingStatus: "pending",
      processingError: undefined,
    });

    return { success: true };
  },
});

// Automatic classification trigger for INT-01A

export const getFeedbackForClassification = internalQuery({
  args: { feedbackId: v.string() },
  handler: async (ctx: any, args) => {
    return await ctx.db
      .query("citizen_feedback")
      .filter((q: any) =>
        q.eq(q.field("_id"), args.feedbackId as never),
      )
      .first();
  },
});

export const getClassificationResultForFeedback = internalQuery({
  args: { feedbackId: v.string() },
  handler: async (ctx: any, args) => {
    return await ctx.db
      .query("ml_classification_results")
      .withIndex("by_feedback_id", (q: any) =>
        q.eq("feedbackId", args.feedbackId),
      )
      .first();
  },
});

export const getPendingFeedback = internalQuery({
  args: {},
  handler: async (ctx: any) => {
    return await ctx.db
      .query("citizen_feedback")
      .filter((q: any) =>
        q.eq(q.field("classificationStatus"), "pending"),
      )
      .limit(10)
      .collect();
  },
});

export const setClassificationStatus = internalMutation({
  args: {
    feedbackId: v.id("citizen_feedback"),
    classificationStatus: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    processingStatus: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    entitiesStatus: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("processing"),
        v.literal("completed"),
        v.literal("failed"),
      ),
    ),
    processingError: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    await ctx.db.patch(args.feedbackId, {
      classificationStatus: args.classificationStatus,
      processingStatus: args.processingStatus,
      ...(args.entitiesStatus !== undefined
        ? { entitiesStatus: args.entitiesStatus }
        : {}),
      ...(args.processingError !== undefined
        ? { processingError: args.processingError }
        : args.classificationStatus === "completed"
          ? { processingError: undefined }
          : {}),
    });
  },
});

export const setProcessingMetadata = internalMutation({
  args: {
    feedbackId: v.id("citizen_feedback"),
    detectedLanguage: v.union(
      v.literal("en"),
      v.literal("te"),
      v.literal("te-Latn"),
      v.literal("kn"),
      v.literal("kn-Latn"),
    ),
    detectedScript: v.string(),
  },
  handler: async (ctx: any, args) => {
    await ctx.db.patch(args.feedbackId, {
      detectedLanguage: args.detectedLanguage,
      detectedScript: args.detectedScript,
    });
  },
});

export const classifyPendingFeedback = internalAction({
  args: {},
  handler: async (ctx: any) => {
    const pendingFeedback: any[] = await ctx.runQuery(
      internal.citizen_feedback.getPendingFeedback,
      {},
    );

    let processed = 0;
    let failed = 0;
    for (const feedback of pendingFeedback) {
      try {
        // Skip already classified feedback (double-check)
        if (feedback.classificationStatus !== "pending") continue;

        // Update status to processing
        await ctx.runMutation(
          internal.citizen_feedback.setClassificationStatus,
          {
            feedbackId: feedback._id,
            classificationStatus: "processing",
            processingStatus: "processing",
          },
        );

        // Trigger classification
        await ctx.runAction(internal.citizen_feedback.classifyFeedback, {
          feedbackId: feedback._id,
        });

        processed++;
      } catch (error) {
        // Log error with diagnostic info but NO feedback content
        const errorMessage = error instanceof Error ? error.message : "Unknown error";
        console.error(`Classification failed for ${feedback._id}: ${errorMessage}`);

        // Mark as failed - preserves original content, allows retry via retryClassification
        await ctx.runMutation(
          internal.citizen_feedback.setClassificationStatus,
          {
            feedbackId: feedback._id,
            classificationStatus: "failed",
            processingStatus: "failed",
            processingError: errorMessage,
          },
        );
        failed++;
      }
    }

    return { processed, failed, total: pendingFeedback.length };
  },
});

// ============================================================
// Automatic Risk Candidate Generation from Citizen Concerns
// ============================================================

/**
 * Generate risk candidates from grouped citizen concerns.
 * Called periodically by cron or can be triggered on-demand.
 */
export const generateRiskCandidatesFromFeedback = internalMutation({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx: any, args) => {
    const currentUser = {
      authId: "system:citizen-feedback-risk-integration",
      name: "System",
      email: "system@risk-automation",
      role: "analyst" as const,
      verificationStatus: "verified" as const,
      isBlocked: false,
      registrationCompleted: true,
      createdAt: Date.now(),
    };

    // Get completed feedback - inline logic to avoid ctx.runQuery issues
    const feedback = await ctx.db
      .query("citizen_feedback")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .filter((q: any) => q.eq(q.field("processingStatus"), "completed"))
      .collect();

    if (feedback.length === 0) {
      return { created: 0, risks: [], warnings: ["No feedback found"] };
    }

    // Inline concern grouping logic (same as getGroupedConcerns)
    const byLocation: Record<string, any[]> = {};
    const byStakeholder: Record<string, any[]> = {};
    const byInfrastructure: Record<string, any[]> = {};

    for (const item of feedback) {
      if (!item.entities) continue;

      const locs = item.entities.locations || [];
      for (const loc of locs) {
        const key = loc.toLowerCase();
        if (!byLocation[key]) byLocation[key] = [];
        byLocation[key].push(item);
      }

      const stakeholders = item.entities.stakeholders || [];
      for (const st of stakeholders) {
        const key = st.toLowerCase();
        if (!byStakeholder[key]) byStakeholder[key] = [];
        byStakeholder[key].push(item);
      }

      const infra = item.entities.infrastructureTypes || [];
      for (const inf of infra) {
        const key = inf.toLowerCase();
        if (!byInfrastructure[key]) byInfrastructure[key] = [];
        byInfrastructure[key].push(item);
      }
    }

    // Build concerns array
    const concerns: {
      concernId: string;
      feedbackIds: string[];
      title: string;
      description: string;
      category: string;
      frequency: number;
      confidenceAvg: number;
      priorityScore: number;
    }[] = [];

    // Build recurring concerns
    for (const [name, items] of Object.entries(byLocation)) {
      if (items.length >= 1) {
        const cats = [...new Set(items.map((i: any) => i.category).filter(Boolean))] as string[];
        const primaryCategory = cats[0] || "unclassified";
        const avgConfidence = items.reduce((sum: number, i: any) => sum + (i.confidence || 0.3), 0) / items.length;
        const categoryWeights: Record<string, number> = {
          environmental: 1.3, social: 1.4, technical: 1.2, financial: 1.3, legal: 1.5, unclassified: 1.0,
        };
        const priorityScore = Math.round(items.length * avgConfidence * (categoryWeights[primaryCategory] || 1.0));

        concerns.push({
          concernId: `concern_location_${name}`,
          feedbackIds: items.map((i: any) => i._id),
          title: `${primaryCategory.charAt(0).toUpperCase() + primaryCategory.slice(1)} concern at ${name}`,
          description: items[0].content.slice(0, 100),
          category: primaryCategory,
          frequency: items.length,
          confidenceAvg: Math.round(avgConfidence * 100) / 100,
          priorityScore,
        });
      }
    }

    for (const [name, items] of Object.entries(byStakeholder)) {
      if (items.length >= 1) {
        const cats = [...new Set(items.map((i: any) => i.category).filter(Boolean))] as string[];
        const primaryCategory = cats[0] || "unclassified";
        const avgConfidence = items.reduce((sum: number, i: any) => sum + (i.confidence || 0.3), 0) / items.length;
        const categoryWeights: Record<string, number> = {
          environmental: 1.3, social: 1.4, technical: 1.2, financial: 1.3, legal: 1.5, unclassified: 1.0,
        };
        const priorityScore = Math.round(items.length * avgConfidence * (categoryWeights[primaryCategory] || 1.0));

        concerns.push({
          concernId: `concern_stakeholder_${name}`,
          feedbackIds: items.map((i: any) => i._id),
          title: `${primaryCategory.charAt(0).toUpperCase() + primaryCategory.slice(1)} concern at ${name}`,
          description: items[0].content.slice(0, 100),
          category: primaryCategory,
          frequency: items.length,
          confidenceAvg: Math.round(avgConfidence * 100) / 100,
          priorityScore,
        });
      }
    }

    for (const [name, items] of Object.entries(byInfrastructure)) {
      if (items.length >= 1) {
        const cats = [...new Set(items.map((i: any) => i.category).filter(Boolean))] as string[];
        const primaryCategory = cats[0] || "unclassified";
        const avgConfidence = items.reduce((sum: number, i: any) => sum + (i.confidence || 0.3), 0) / items.length;
        const categoryWeights: Record<string, number> = {
          environmental: 1.3, social: 1.4, technical: 1.2, financial: 1.3, legal: 1.5, unclassified: 1.0,
        };
        const priorityScore = Math.round(items.length * avgConfidence * (categoryWeights[primaryCategory] || 1.0));

        concerns.push({
          concernId: `concern_infrastructure_${name}`,
          feedbackIds: items.map((i: any) => i._id),
          title: `${primaryCategory.charAt(0).toUpperCase() + primaryCategory.slice(1)} concern at ${name}`,
          description: items[0].content.slice(0, 100),
          category: primaryCategory,
          frequency: items.length,
          confidenceAvg: Math.round(avgConfidence * 100) / 100,
          priorityScore,
        });
      }
    }

    // Add unclassified concerns
    const unclassifiedItems = feedback.filter((i: any) => !i.category || i.category === "unclassified");
    const processedGroups = new Set<string>();

    for (const item of unclassifiedItems) {
      if (processedGroups.has(`unclassified:${item._id}`)) continue;

      concerns.push({
        concernId: `concern_unclassified_${item._id}`,
        feedbackIds: [item._id],
        title: "Unclassified concern - needs review",
        description: item.content.slice(0, 100),
        category: "unclassified",
        frequency: 1,
        confidenceAvg: item.confidence || 0.3,
        priorityScore: 2,
      });
      processedGroups.add(`unclassified:${item._id}`);
    }

    const createdRisks: string[] = [];
    const warnings: string[] = [];

    // Sort by priority score and frequency
    concerns.sort((a, b) => b.priorityScore - a.priorityScore || b.frequency - a.frequency);

    // Process concerns
    for (const concern of concerns) {
      if (concern.frequency < 1) continue;
      if (concern.category === "unclassified") {
        warnings.push(
          `Unclassified concern ${concern.concernId} requires human review`,
        );
        continue;
      }

      // Parse concernId to extract type and name for unified dedup key
      // concernId format: concern_${type}_${name} or concern_unclassified_${id}
      const concernIdParts = concern.concernId.match(/^concern_(location|stakeholder|infrastructure|unclassified)_(.+)$/);
      let concernType: string;
      let concernName: string;
      if (concernIdParts) {
        concernType = concernIdParts[1];
        concernName = concernIdParts[2];
      } else {
        concernType = "unknown";
        concernName = concern.concernId;
      }

      const dedupKey = buildUnifiedDedupKey(args.projectId as unknown as string, concern.category, concernType, concernName ?? "");

      const existingRisks = await ctx.db
        .query("risks")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .collect();

      const existingRisk = existingRisks.find((r: any) =>
        r.auditTrail?.some((entry: any) => entry.notes?.includes(dedupKey))
      );

      if (existingRisk) {
        warnings.push(`Risk already exists for concern ${concern.concernId}`);
        continue;
      }

      const relatedFeedback = feedback.filter((fb: any) =>
        concern.feedbackIds?.includes(fb._id)
      );

      if (relatedFeedback.length === 0) {
        continue;
      }

      const now = Date.now();
      const riskId = await ctx.db.insert("risks", {
        projectId: args.projectId,
        entityId: undefined,
        stakeholderId: undefined,
        locationId: undefined,
        title: `Risk: ${concern.title}`,
        description: concern.description,
        category: concern.category,
        likelihood: undefined,
        impact: undefined,
        exposure: undefined,
        inherentRiskScore: null,
        residualRiskScore: undefined,
        riskLevel: "INSUFFICIENT_DATA",
        status: "PENDING_REVIEW",
        auditTrail: [
          {
            action: "identified",
            performedBy: currentUser.authId,
            performedAt: now,
            notes: `Auto-generated from citizen concern group. Dedup key: ${dedupKey}. Frequency: ${concern.frequency}. Priority score: ${concern.priorityScore}`,
          },
        ],
        createdBy: currentUser.authId,
        createdAt: now,
        updatedAt: now,
      });

      for (const feedbackItem of relatedFeedback) {
        await ctx.db.insert("evidence_items", {
          riskId,
          evidenceType: "CITIZEN_VOICE",
          evidenceRef: feedbackItem._id,
          sourceEvidenceType: "reported_concern",
          relevance: "primary",
          evidenceStrength: "unverified",
          verificationStatus: "unverified",
          sourcePassage: feedbackItem.content.slice(0, 500),
          addedBy: currentUser.authId,
          addedAt: now,
        });
      }

      createdRisks.push(riskId);
    }

    return {
      created: createdRisks.length,
      risks: createdRisks,
      warnings,
    };
  },
});

/**
 * Populate Knowledge Graph with entities from classified citizen feedback.
 * Reuses entities already extracted during classification - no duplicate extraction.
 * Called after classification completes via scheduler.
 */
export const populateKnowledgeGraphFromFeedback = internalMutation({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx: any, args) => {
    // Get completed feedback with entities
    const feedback = await ctx.db
      .query("citizen_feedback")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .filter((q: any) => q.eq(q.field("processingStatus"), "completed"))
      .filter((q: any) => q.neq(q.field("entities"), undefined))
      .collect();

    const now = Date.now();
    let entitiesCreated = 0;
    let relationshipsCreated = 0;
    const entityIds = new Map<string, string>();

    async function getOrCreateEntity(
      entityType: "stakeholder" | "location" | "infrastructure_type",
      name: string,
    ): Promise<string> {
      const key = `${entityType}:${name.trim().toLowerCase()}`;
      const cached = entityIds.get(key);
      if (cached) return cached;

      const existing = await ctx.db
        .query("graph_entities")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .filter((q: any) => q.eq(q.field("entityType"), entityType))
        .collect();

      const existingMatch = existing.find((e: any) =>
        e.name.toLowerCase() === name.toLowerCase(),
      );

      if (existingMatch) {
        entityIds.set(key, existingMatch._id);
        return existingMatch._id;
      }

      const entityId = await ctx.db.insert("graph_entities", {
        projectId: args.projectId,
        entityType: entityType,
        name: name.trim(),
        description: undefined,
        createdAt: now,
        createdBy: "system:citizen-feedback-kg-integration",
        sourceDocumentId: undefined, // From feedback, not document
      });

      entityIds.set(key, entityId);
      entitiesCreated++;
      return entityId;
    }

    async function createRelationshipIfMissing(
      feedbackId: string,
      sourceId: string,
      targetId: string,
      relationshipType: "LOCATED_IN" | "AFFECTS" | "RELATED_TO",
      sourcePassage: string,
    ) {
      const existing = await ctx.db
        .query("graph_relationships")
        .withIndex("by_evidence", (q: any) => q.eq("evidenceRef", feedbackId))
        .filter((q: any) =>
          q.and(
            q.eq(q.field("sourceId"), sourceId),
            q.eq(q.field("targetId"), targetId),
            q.eq(q.field("relationshipType"), relationshipType),
          ),
        )
        .first();
      if (existing) return;

      await ctx.db.insert("graph_relationships", {
        projectId: args.projectId,
        sourceType: "project",
        sourceId,
        targetType: "entity",
        targetId,
        relationshipType,
        evidenceRef: feedbackId,
        sourcePassage,
        evidenceType: "reported_concern",
        confidence: 0.5,
        createdBy: "system:citizen-feedback-kg-integration",
        createdAt: now,
      });
      relationshipsCreated++;
    }

    for (const item of feedback) {
      const content = item.content;
      for (const location of new Set<string>(
        (item.entities?.locations ?? []) as string[],
      )) {
        const entityId = await getOrCreateEntity("location", location);
        await createRelationshipIfMissing(
          item._id,
          args.projectId,
          entityId,
          "LOCATED_IN",
          content,
        );
      }
      for (const stakeholder of new Set<string>(
        (item.entities?.stakeholders ?? []) as string[],
      )) {
        const entityId = await getOrCreateEntity("stakeholder", stakeholder);
        await createRelationshipIfMissing(
          item._id,
          args.projectId,
          entityId,
          "AFFECTS",
          content,
        );
      }
      for (const infrastructure of new Set(
        (item.entities?.infrastructureTypes ?? []) as string[],
      )) {
        const entityId = await getOrCreateEntity(
          "infrastructure_type",
          infrastructure,
        );
        await createRelationshipIfMissing(
          item._id,
          args.projectId,
          entityId,
          "RELATED_TO",
          content,
        );
      }
    }

    await ctx.scheduler.runAfter(
      0,
      internal.citizen_feedback.generateRiskCandidatesFromFeedback,
      { projectId: args.projectId },
    );

    return { entitiesCreated, relationshipsCreated, warnings: [] };
  },
});
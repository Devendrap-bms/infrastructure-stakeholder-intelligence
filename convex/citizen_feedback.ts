import { v } from "convex/values";
import { mutation, query, internalAction } from "./_generated/server";
import { authComponent } from "./auth";
import { internal } from "./_generated/api";

// Get current application user from Better Auth
type AppUser = {
  authId: string;
  name: string;
  email: string;
  role: "analyst" | "planner" | "admin";
  verificationStatus: "unverified" | "verified";
  isBlocked: boolean;
  registrationCompleted: boolean;
  createdAt: number;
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
  // registrationCompleted doesn't apply for feedback submitters, but checking for consistency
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
    submittedBy: v.optional(v.string()),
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

    const feedbackId = ctx.db.insert("citizen_feedback", {
      projectId: args.projectId,
      content: args.content, // Original text preserved exactly
      language: args.language,
      source: args.source,
      submittedBy: args.submittedBy,
      submittedAt: now,
      processingStatus: "pending",
      classificationStatus: "pending",
      entitiesStatus: "pending",
      humanReviewStatus: "pending",
      reviewHistory: [],
      // Category, confidence, entities remain undefined until ML processes
    });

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
      .filter((q: any) => q.eq("_id", args.feedbackId))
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

    return feedback;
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

    return feedback;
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
      .filter((q: any) => q.eq("_id", args.feedbackId))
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
      .filter((q: any) => q.eq("_id", args.feedbackId))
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
      .filter((q: any) => q.eq("_id", args.feedbackId))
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

// Delete feedback (only owner, with content preservation in history)
export const deleteFeedback = mutation({
  args: { feedbackId: v.id("citizen_feedback") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const feedback = await ctx.db
      .query("citizen_feedback")
      .filter((q: any) => q.eq("_id", args.feedbackId))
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
    ctx.db.delete(args.feedbackId);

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

export const classifyFeedback = internalAction({
  args: {
    feedbackId: v.string(),
  },
  handler: async (ctx: any, args): Promise<ClassificationResponse> => {
    // Fetch feedback to get content
    const feedback: any = await ctx.db
      .query("citizen_feedback")
      .filter((q: any) => q.eq("_id", args.feedbackId as never))
      .first();

    if (!feedback) {
      throw new Error("Feedback not found");
    }

    // Check if already classified to prevent duplicate work
    const existingResult: any = await ctx.db
      .query("ml_classification_results")
      .withIndex("by_feedback_id", (q: any) => q.eq("feedbackId", args.feedbackId))
      .first();

    if (existingResult) {
      return {
        status: "duplicate",
        feedbackId: args.feedbackId,
        category: existingResult.category,
        confidence: existingResult.confidence,
      };
    }

    // Get ML service URL from environment
    const ML_SERVICE_URL = process.env.ML_SERVICE_URL || process.env.NEXT_PUBLIC_ML_SERVICE_URL;
    if (!ML_SERVICE_URL) {
      throw new Error("ML_SERVICE_URL not configured");
    }

    type Category = "environmental" | "social" | "technical" | "financial" | "legal" | "unclassified";
    type ClassificationResult = {
      category: Category;
      confidence: number;
      method: string;
      isModelReady: boolean;
    };

    // Call ML service /classify endpoint
    const classifyResponse = await fetch(`${ML_SERVICE_URL}/classify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        texts: [feedback.content],
        languages: [feedback.language],
      }),
    });

    if (!classifyResponse.ok) {
      const error = await classifyResponse.json().catch(() => ({}));
      throw new Error(`ML service error: ${classifyResponse.status} ${error.error || classifyResponse.statusText}`);
    }

    const classificationData: { results?: ClassificationResult[] } = await classifyResponse.json();

    // Extract single result from response
    const result = classificationData.results?.[0];
    if (!result) {
      throw new Error("ML service returned no classification result");
    }

    // If unclassified, leave feedback pending for human review
    if (result.category === "unclassified") {
      await ctx.db.patch(args.feedbackId as never, {
        classificationStatus: "completed",
        entitiesStatus: "completed",
        processingStatus: "completed",
      });
      return {
        status: "success",
        feedbackId: args.feedbackId,
        category: "unclassified",
        confidence: result.confidence,
        method: result.method,
        isModelReady: result.isModelReady,
      };
    }

    // Extract entities via /extract
    const extractResponse = await fetch(`${ML_SERVICE_URL}/extract`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        texts: [feedback.content],
        languages: [feedback.language],
      }),
    });

    const extractData: { results?: any } = await extractResponse.json().catch(() => ({ results: [] }));
    // /extract returns { results: EntityExtraction[] } - one entry per input text
    const entitiesResult = Array.isArray(extractData.results)
      ? extractData.results[0]
      : undefined;

    // Prepare entities object
    const entities = entitiesResult ? {
      locations: entitiesResult.locations || [],
      stakeholders: entitiesResult.stakeholders || [],
      infrastructureTypes: entitiesResult.infrastructureTypes || [],
      dates: entitiesResult.dates || [],
    } : undefined;

    // Write classification result back via internal mutation
    const writeResult: any = await ctx.runMutation(internal.ml_service.writeClassificationResults, {
      feedbackId: args.feedbackId,
      category: result.category as Category,
      confidence: result.confidence,
      method: result.method,
      isModelReady: result.isModelReady,
      entities,
    });

    return {
      status: "success",
      feedbackId: args.feedbackId,
      category: result.category,
      confidence: result.confidence,
      method: result.method,
      isModelReady: result.isModelReady,
      duplicate: writeResult.duplicate,
    };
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
    });

    return { success: true };
  },
});

// Automatic classification trigger for INT-01A

export const classifyPendingFeedback = internalAction({
  args: {},
  handler: async (ctx: any) => {
    // Find feedback with pending classification status
    const pendingFeedback = await ctx.db
      .query("citizen_feedback")
      .filter((q: any) => q.eq("classificationStatus", "pending"))
      .limit(10) // Process in batches of 10
      .collect();

    let processed = 0;
    for (const feedback of pendingFeedback) {
      try {
        // Skip already classified feedback (double-check)
        if (feedback.classificationStatus !== "pending") continue;

        // Update status to processing
        await ctx.db.patch(feedback._id, {
          classificationStatus: "processing",
          processingStatus: "processing",
        });

        // Trigger classification
        await ctx.runAction(internal.citizen_feedback.classifyFeedback, {
          feedbackId: feedback._id,
        });

        processed++;
      } catch (error) {
        // Log error but continue processing others
        console.error(`Classification failed for ${feedback._id}:`, error);
        await ctx.db.patch(feedback._id, {
          classificationStatus: "failed",
          processingStatus: "failed",
        });
      }
    }

    return { processed, total: pendingFeedback.length };
  },
});

// ============================================================
// Automatic Risk Candidate Generation from Citizen Concerns
// ============================================================

/**
 * Generate risk candidates from grouped citizen concerns.
 * Called periodically by cron or can be triggered on-demand.
 */
export const generateRiskCandidatesFromFeedback = internalAction({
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

      const dedupKey = `citizen_feedback:${concern.concernId}`;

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

      try {
        const relatedFeedback = feedback.filter((fb: any) =>
          concern.feedbackIds?.includes(fb._id)
        );

        if (relatedFeedback.length === 0) {
          continue;
        }

        const now = Date.now();
        const riskId = ctx.db.insert("risks", {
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
              notes: `Auto-generated from citizen concern group. Feedback group: ${dedupKey}. Frequency: ${concern.frequency}. Priority score: ${concern.priorityScore}`,
            },
          ],
          createdBy: currentUser.authId,
          createdAt: now,
          updatedAt: now,
        });

        for (const feedbackItem of relatedFeedback) {
          ctx.db.insert("evidence_items", {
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
      } catch (e) {
        warnings.push(`Failed to create risk for concern ${concern.concernId}: ${(e as Error).message}`);
      }
    }

    return {
      created: createdRisks.length,
      risks: createdRisks,
      warnings,
    };
  },
});

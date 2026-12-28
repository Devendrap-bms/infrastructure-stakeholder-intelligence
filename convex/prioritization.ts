import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { query, mutation } from "./_generated/server";
import { listAccessibleProjects } from "./access";
import { authComponent } from "./auth";
import {
  PRIORITIZATION_WEIGHTS,
  EVIDENCE_QUALITY_WEIGHTS,
  RISK_LEVEL_WEIGHTS,
  PUBLIC_STATUSES,
  type ComponentScore,
  computeCitizenDemand,
  computeUrgencyPublicNeed,
  computeRiskIntelligence,
  computeFeasibility,
  computeEvidenceCompleteness,
  computeProjectPriorityPure,
} from "./prioritization_helpers";

// Type definitions
type AppUser = {
  authId: string;
  name: string;
  email: string;
  role: "admin" | "department_admin" | "project_manager" | "analyst" | "citizen";
  verificationStatus: "unverified" | "verified";
  isBlocked: boolean;
  registrationCompleted: boolean;
  createdAt: number;
  departmentId?: Id<"departments">;
};

type ProjectPriorityResult = {
  projectId: string;
  projectName: string;
  projectStatus: string;
  isPublic: boolean;
  overallScore: number;
  rank: number;
  components: {
    citizenDemand: ComponentScore;
    urgencyPublicNeed: ComponentScore;
    riskIntelligence: ComponentScore;
    feasibility: ComponentScore;
    evidenceCompleteness: ComponentScore;
  };
  recommendation: string;
  explanation: string;
  reviewStatus: "pending" | "reviewed" | "finalized";
  reviewedBy?: string;
  reviewedAt?: number;
  reviewNotes?: string;
  createdAt: number;
  updatedAt: number;
};

async function getCurrentAppUser(ctx: unknown): Promise<AppUser | null> {
  const db = (ctx as any).db;
  const betterAuthUser = await authComponent.safeGetAuthUser(ctx as any);
  if (!betterAuthUser) return null;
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

async function checkProjectAccess(
  ctx: unknown,
  projectId: string,
  currentUser: AppUser,
): Promise<"owner" | "editor" | "viewer" | "none"> {
  const db = (ctx as any).db;
  const project = await db.get(projectId);
  if (!project) throw new Error("Project not found");
  if (currentUser.role === "citizen") return "none";
  if (project.ownerId === currentUser.authId) return "owner";
  if (currentUser.role === "admin") return "none";
  const membership = (await db
    .query("project_members")
    .withIndex("project_user", (q: any) =>
      q.eq("projectId", projectId).eq("userId", currentUser.authId),
    )
    .first()) as any;
  return membership ? membership.role : "none";
}

async function requirePrioritizationOfficial(
  ctx: any,
  projectId: string,
  currentUser: AppUser,
  requireEditor = false,
): Promise<void> {
  if (
    currentUser.role !== "admin" &&
    currentUser.role !== "department_admin" &&
    currentUser.role !== "project_manager" &&
    currentUser.role !== "analyst"
  ) {
    throw new Error(
      "You don't have permission to access this project",
    );
  }

  const project = await ctx.db.get(projectId);
  if (!project) throw new Error("Project not found");

  const accessLevel = await checkProjectAccess(
    ctx,
    projectId,
    currentUser,
  );
  if (accessLevel === "none") {
    throw new Error("Unauthorized: Project access required");
  }
  if (requireEditor && accessLevel !== "owner" && accessLevel !== "editor") {
    throw new Error("Unauthorized: Editor or owner access required");
  }
}

// Convex-backed implementations that fetch data and call pure helpers

async function computeCitizenDemandConvex(ctx: any, projectId: string): Promise<ComponentScore> {
  const feedback = await ctx.db
    .query("citizen_feedback")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .filter((q: any) => q.eq(q.field("processingStatus"), "completed"))
    .collect();
  return computeCitizenDemand(
    feedback.map((f: any) => ({ category: f.category, confidence: f.confidence })),
  );
}

async function computeUrgencyPublicNeedConvex(ctx: any, projectId: string): Promise<ComponentScore> {
  const project = await ctx.db.get(projectId);
  if (!project) {
    return {
      score: 0,
      label: "Urgency & public need",
      explanation: "Project not found.",
      dataPoints: [],
      isInferred: false,
      missingData: true,
    };
  }
  return computeUrgencyPublicNeed({
    status: project.status,
    description: project.description,
    expectedEndDate: project.expectedEndDate,
    startDate: project.startDate,
  });
}

async function computeRiskIntelligenceConvex(ctx: any, projectId: string): Promise<ComponentScore> {
  const risks = await ctx.db
    .query("risks")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .collect();

  // Also get historical analogues linked to this project via RELATED_TO or ASSOCIATED_WITH relationships
  // These provide HISTORICAL_ANALOG evidence but remain unverified
  const historicalRelationships = await ctx.db
    .query("graph_relationships")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .filter((q: any) =>
      q.and(
        q.eq(q.field("targetType"), "historical_case"),
        q.or(
          q.eq(q.field("relationshipType"), "RELATED_TO"),
          q.eq(q.field("relationshipType"), "ASSOCIATED_WITH"),
        ),
      ),
    )
    .collect();

  // Fetch the actual historical evidence for each relationship
  const historicalAnalogues = await Promise.all(
    historicalRelationships.map(async (rel: any) => {
      const historical = await ctx.db.get("historical_evidence", rel.targetId);
      return {
        historicalEvidenceId: rel.targetId,
        // Use available fields from historical_evidence schema
        infrastructureTypes: historical?.infrastructureTypes || [],
        relatedCategories: historical?.relatedCategories || [],
        // Confidence from the relationship itself (stored in graph_relationships)
        confidence: rel.confidence,
        // Evidence type from the relationship
        evidenceType: rel.evidenceType,
      };
    })
  );

  return computeRiskIntelligence(
    risks.map((r: any) => ({
      _id: r._id,
      riskLevel: r.riskLevel,
      status: r.status,
      inherentRiskScore: r.inherentRiskScore,
    })),
    historicalAnalogues,
  );
}

async function computeFeasibilityConvex(ctx: any, projectId: string): Promise<ComponentScore> {
  const project = await ctx.db.get(projectId);
  const documents = await ctx.db
    .query("documents")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .collect();
  return computeFeasibility(
    { expectedEndDate: project?.expectedEndDate, startDate: project?.startDate },
    documents.map((d: any) => ({
      documentType: d.documentType,
      verificationStatus: d.verificationStatus,
      processingStatus: d.processingStatus,
    })),
  );
}

async function computeEvidenceCompletenessConvex(ctx: any, projectId: string): Promise<ComponentScore> {
  const feedback = await ctx.db
    .query("citizen_feedback")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .filter((q: any) => q.eq(q.field("processingStatus"), "completed"))
    .collect();

  const risks = await ctx.db
    .query("risks")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .collect();

  let evidenceItems: any[] = [];
  for (const risk of risks) {
    const riskEvidence = await ctx.db
      .query("evidence_items")
      .withIndex("by_risk", (q: any) => q.eq("riskId", risk._id))
      .collect();
    evidenceItems.push(...riskEvidence);
  }

  return computeEvidenceCompleteness(
    feedback.map((f: any) => ({ verificationStatus: f.verificationStatus })),
    risks.map((r: any) => ({ _id: r._id })),
    evidenceItems.map((e: any) => ({ evidenceType: e.evidenceType, verificationStatus: e.verificationStatus })),
  );
}

async function computeProjectPriorityConvex(
  ctx: any,
  projectId: string,
): Promise<Omit<ProjectPriorityResult, "rank" | "reviewStatus" | "reviewedBy" | "reviewedAt" | "reviewNotes" | "createdAt" | "updatedAt">> {
  const project = await ctx.db.get(projectId);
  if (!project) throw new Error("Project not found");

  const [
    citizenDemand,
    urgencyPublicNeed,
    riskIntelligence,
    feasibility,
    evidenceCompleteness,
  ] = await Promise.all([
    computeCitizenDemandConvex(ctx, projectId),
    computeUrgencyPublicNeedConvex(ctx, projectId),
    computeRiskIntelligenceConvex(ctx, projectId),
    computeFeasibilityConvex(ctx, projectId),
    computeEvidenceCompletenessConvex(ctx, projectId),
  ]);

  // Weighted combination
  const overallScore = Math.round(
    citizenDemand.score * PRIORITIZATION_WEIGHTS.citizenDemand +
    urgencyPublicNeed.score * PRIORITIZATION_WEIGHTS.urgencyPublicNeed +
    riskIntelligence.score * PRIORITIZATION_WEIGHTS.riskIntelligence +
    feasibility.score * PRIORITIZATION_WEIGHTS.feasibility +
    evidenceCompleteness.score * PRIORITIZATION_WEIGHTS.evidenceCompleteness
  );

  const isPublic = PUBLIC_STATUSES.includes(project.status as any);

  // Build recommendation
  const components = {
    citizenDemand,
    urgencyPublicNeed,
    riskIntelligence,
    feasibility,
    evidenceCompleteness,
  };

  const strongComponents = Object.entries(components)
    .filter(([, c]) => c.score >= 70)
    .map(([k]) => k)
    .join(", ") || "none";

  const weakComponents = Object.entries(components)
    .filter(([, c]) => c.score < 40 && !c.missingData)
    .map(([k]) => k)
    .join(", ") || "none";

  const missingDataComponents = Object.entries(components)
    .filter(([, c]) => c.missingData)
    .map(([k]) => k)
    .join(", ") || "none";

  let recommendation = "";
  if (overallScore >= 75) {
    recommendation = "High priority — strong across multiple dimensions";
  } else if (overallScore >= 55) {
    recommendation = "Medium priority — mixed strengths and gaps";
  } else {
    recommendation = "Lower priority — significant gaps or limited demand/evidence";
  }

  let explanation = `Overall score ${overallScore}/100 (weights: citizen demand ${Math.round(PRIORITIZATION_WEIGHTS.citizenDemand*100)}%, urgency ${Math.round(PRIORITIZATION_WEIGHTS.urgencyPublicNeed*100)}%, risk ${Math.round(PRIORITIZATION_WEIGHTS.riskIntelligence*100)}%, feasibility ${Math.round(PRIORITIZATION_WEIGHTS.feasibility*100)}%, evidence ${Math.round(PRIORITIZATION_WEIGHTS.evidenceCompleteness*100)}%). `;

  if (strongComponents !== "none") {
    explanation += `Strengths: ${strongComponents}. `;
  }
  if (weakComponents !== "none") {
    explanation += `Areas needing attention: ${weakComponents}. `;
  }
  if (missingDataComponents !== "none") {
    explanation += `Missing data (not scored as zero): ${missingDataComponents}. `;
  }

  explanation += "High risk does not automatically lower priority — officials must review risks and mitigations. This is a recommendation; final decision rests with authorized officials.";

  return {
    projectId,
    projectName: project.name,
    projectStatus: project.status,
    isPublic,
    overallScore,
    components,
    recommendation,
    explanation,
  };
}

// Export queries and mutations

// Get prioritized projects for a user (all accessible projects ranked)
export const getPrioritizedProjects = query({
  args: {
    includeDrafts: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (currentUser.role === "citizen") {
      throw new Error(
        "Unauthorized: Citizen cannot access prioritization",
      );
    }

    const accessibleProjects = await listAccessibleProjects(ctx, currentUser);

    // Filter drafts if requested
    const projectsToRank = args.includeDrafts
      ? accessibleProjects
      : accessibleProjects.filter((p: any) => PUBLIC_STATUSES.includes(p.status as any));

    // Compute priority for each
    const results = await Promise.all(
      projectsToRank.map(async (project: any) => {
        const computed = await computeProjectPriorityConvex(ctx, project._id);
        return computed;
      }),
    );

    // Sort by overall score descending
    results.sort((a, b) => b.overallScore - a.overallScore);

    // Add rank
    const ranked = results.map((r, i) => ({
      ...r,
      rank: i + 1,
      reviewStatus: "pending" as const,
    }));

    const limited = args.limit ? ranked.slice(0, args.limit) : ranked;

    return {
      projects: limited,
      total: ranked.length,
      generatedAt: Date.now(),
    };
  },
});

// Get single project priority details
export const getProjectPriority = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    await requirePrioritizationOfficial(ctx, args.projectId, currentUser);

    const computed = await computeProjectPriorityConvex(ctx, args.projectId);
    return {
      ...computed,
      rank: 1, // Single project - rank not applicable
      reviewStatus: "pending" as const,
    };
  },
});

// Official review of prioritization recommendation
export const reviewProjectPriority = mutation({
  args: {
    projectId: v.id("projects"),
    reviewStatus: v.union(v.literal("reviewed"), v.literal("finalized")),
    notes: v.optional(v.string()),
    overrideScore: v.optional(v.number()), // Official can override computed score
    overrideRecommendation: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    await requirePrioritizationOfficial(
      ctx,
      args.projectId,
      currentUser,
      true,
    );

    // Get current system recommendation to preserve
    const computed = await computeProjectPriorityConvex(ctx, args.projectId);

    // Validate override score if provided
    if (args.overrideScore !== undefined) {
      if (args.overrideScore < 0 || args.overrideScore > 100) {
        throw new Error("Invalid overrideScore: must be between 0 and 100");
      }
      // Require explanation for override
      if (!args.notes || args.notes.trim().length === 0) {
        throw new Error("Override requires explanation in notes");
      }
    }

    // Require notes for finalized status
    if (args.reviewStatus === "finalized" && (!args.notes || args.notes.trim().length === 0)) {
      throw new Error("Finalized review requires explanation in notes");
    }

    const now = Date.now();
    const methodologyVersion = "1.0"; // PRIORITIZATION_WEIGHTS version

    // Check if review already exists for this project
    const existingReview = await ctx.db
      .query("priority_reviews")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .order("desc", "reviewedAt")
      .first();

    if (existingReview?.reviewStatus === "finalized") {
      if (args.reviewStatus !== "finalized") {
        throw new Error(
          "Cannot change a finalized prioritization review to reviewed",
        );
      }
    }

    const duplicateRequest =
      existingReview &&
      existingReview.reviewStatus === args.reviewStatus &&
      existingReview.overrideScore === args.overrideScore &&
      existingReview.overrideRecommendation ===
        args.overrideRecommendation &&
      existingReview.notes === args.notes;
    if (duplicateRequest) {
      return {
        success: true,
        duplicate: true,
        review: existingReview,
      };
    }

    let reviewId: Id<"priority_reviews">;
    if (existingReview) {
      // Append to history
      const historyEntry = {
        action: args.reviewStatus,
        performedBy: currentUser.authId,
        performedAt: now,
        previousStatus: existingReview.reviewStatus,
        newStatus: args.reviewStatus,
        previousOverrideScore: existingReview.overrideScore,
        newOverrideScore: args.overrideScore,
        notes: args.notes,
      };

      await ctx.db.patch(existingReview._id, {
        reviewStatus: args.reviewStatus,
        overrideScore: args.overrideScore,
        overrideRecommendation: args.overrideRecommendation,
        notes: args.notes,
        reviewedBy: currentUser.authId,
        reviewedAt: now,
        reviewHistory: [...existingReview.reviewHistory, historyEntry],
      });
      reviewId = existingReview._id;
    } else {
      // Create new review record
      const historyEntry = {
        action: args.reviewStatus,
        performedBy: currentUser.authId,
        performedAt: now,
        newStatus: args.reviewStatus,
        newOverrideScore: args.overrideScore,
        notes: args.notes,
      };

      reviewId = await ctx.db.insert("priority_reviews", {
        projectId: args.projectId,
        originalScore: computed.overallScore,
        originalRecommendation: computed.recommendation,
        originalExplanation: computed.explanation,
        originalWeights: PRIORITIZATION_WEIGHTS,
        reviewStatus: args.reviewStatus,
        overrideScore: args.overrideScore,
        overrideRecommendation: args.overrideRecommendation,
        notes: args.notes,
        reviewedBy: currentUser.authId,
        reviewedAt: now,
        methodologyVersion,
        reviewHistory: [historyEntry],
      });
    }

    // Return the full review record
    const review = await ctx.db.get(reviewId);
    return {
      success: true,
      review,
    };
  },
});

// Get priority reviews for a project
export const getProjectPriorityReviews = query({
  args: { projectId: v.id("projects") },
 handler: async (ctx, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    await requirePrioritizationOfficial(ctx, args.projectId, currentUser);

    const reviews = await ctx.db
      .query("priority_reviews")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .order("desc")
      .collect();

    return { reviews };
  },
});

// Get all priority reviews (role-based access)
export const getAllPriorityReviews = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    // Citizens cannot access prioritization data
    if (currentUser.role === "citizen") {
      throw new Error("Unauthorized: Citizen cannot access prioritization");
    }

    // Get accessible projects based on role
    let accessibleProjectIds: string[] = [];

    if (currentUser.role === "admin" || currentUser.role === "analyst") {
      // Admin and analyst can see all projects
      const allProjects = await ctx.db.query("projects").collect();
      accessibleProjectIds = allProjects.map((p: any) => p._id);
    } else if (currentUser.role === "department_admin") {
      // Department admin can only see their department's projects
      if (currentUser.departmentId) {
        const deptProjects = await ctx.db
          .query("projects")
          .withIndex("by_department", (q: any) =>
            q.eq("departmentId", currentUser.departmentId),
          )
          .collect();
        accessibleProjectIds = deptProjects.map((p: any) => p._id);
      }
    } else if (currentUser.role === "project_manager") {
      // Project manager can only see their owned projects
      const ownedProjects = await ctx.db
        .query("projects")
        .withIndex("by_owner", (q: any) => q.eq("ownerId", currentUser.authId))
        .collect();
      accessibleProjectIds = ownedProjects.map((p: any) => p._id);

      // Also get projects they're a member of
      const memberships = await ctx.db
        .query("project_members")
        .withIndex("user_projects", (q: any) =>
          q.eq("userId", currentUser.authId),
        )
        .collect();
      const memberProjectIds = memberships.map((m: any) => m.projectId);
      accessibleProjectIds = [...new Set([...accessibleProjectIds, ...memberProjectIds])];
    }

    if (accessibleProjectIds.length === 0) {
      return { reviews: [] };
    }

    // Get reviews for accessible projects
    const reviews = await ctx.db
      .query("priority_reviews")
      .filter((r: any) => accessibleProjectIds.includes(r.projectId))
      .order("desc", "reviewedAt")
      .take(args.limit || 50);

    return { reviews };
  },
});

// Get cross-project prioritization for officials (all projects, not just accessible)
// Requires admin role
export const getAllProjectsPrioritization = query({
  args: {
    includeDrafts: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    if (currentUser.role === "citizen") {
      throw new Error("You don't have permission to access this resource");
    }

    const accessibleProjects = await listAccessibleProjects(ctx, currentUser);
    const projectsToRank = args.includeDrafts
      ? accessibleProjects
      : accessibleProjects.filter((p: any) => PUBLIC_STATUSES.includes(p.status as any));

    const results = await Promise.all(
      projectsToRank.map(async (project: any) => {
        const computed = await computeProjectPriorityConvex(ctx, project._id);
        return computed;
      }),
    );

    results.sort((a, b) => b.overallScore - a.overallScore);

    const ranked = results.map((r, i) => ({
      ...r,
      rank: i + 1,
      reviewStatus: "pending" as const,
    }));

    const limited = args.limit ? ranked.slice(0, args.limit) : ranked;

    return {
      projects: limited,
      total: ranked.length,
      generatedAt: Date.now(),
    };
  },
});

function formatUniqueLocation(project: any): string {
  const raw = [
    project.location?.address,
    project.city,
    project.district,
    project.state,
  ].filter((v): v is string => typeof v === "string" && v.trim().length > 0);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw) {
    const trimmed = part.trim();
    const key = trimmed.toLowerCase();
    if (!seen.has(key) && !out.some((prev) => prev.toLowerCase().includes(key))) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out.join(", ") || "Location not set";
}

export const getRiskPrioritizationDashboard = query({
  args: {},
  handler: async (ctx: any) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (currentUser.role === "citizen") {
      throw new Error("You don't have permission to access Risk & Project Prioritisation");
    }

    const projects = await listAccessibleProjects(ctx, currentUser);

    const rows = await Promise.all(
      projects.map(async (project: any) => {
        const computed = await computeProjectPriorityConvex(ctx, project._id);

        const risks = await ctx.db
          .query("risks")
          .withIndex("by_project", (q: any) => q.eq("projectId", project._id))
          .collect();

        const acceptedRisks = risks.filter((r: any) => r.status === "ACCEPTED");
        const pendingRisks = risks.filter((r: any) => r.status === "PENDING_REVIEW");

        let verifiedEvidenceCount = 0;
        let pendingEvidenceCount = 0;
        const seenEv = new Set<string>();
        for (const risk of risks) {
          const evs = await ctx.db
            .query("evidence_items")
            .withIndex("by_risk", (q: any) => q.eq("riskId", risk._id))
            .collect();
          for (const ev of evs) {
            if (seenEv.has(ev._id)) continue;
            seenEv.add(ev._id);
            if (ev.verificationStatus === "verified") verifiedEvidenceCount++;
            else pendingEvidenceCount++;
          }
        }

        const feedback = await ctx.db
          .query("citizen_feedback")
          .withIndex("by_project", (q: any) => q.eq("projectId", project._id))
          .collect();

        const historicalRels = await ctx.db
          .query("graph_relationships")
          .withIndex("by_project", (q: any) => q.eq("projectId", project._id))
          .filter((q: any) =>
            q.and(
              q.eq(q.field("targetType"), "historical_case"),
              q.or(
                q.eq(q.field("relationshipType"), "RELATED_TO"),
                q.eq(q.field("relationshipType"), "ASSOCIATED_WITH"),
              ),
            ),
          )
          .collect();

        const levelOrder = {
          critical: 4,
          high: 3,
          medium: 2,
          low: 1,
          INSUFFICIENT_DATA: 0,
        } as const;
        let highestRiskLevel: keyof typeof levelOrder = "INSUFFICIENT_DATA";
        for (const r of risks) {
          if (r.status === "REJECTED") continue;
          const lvl = (r.riskLevel || "INSUFFICIENT_DATA") as keyof typeof levelOrder;
          if (levelOrder[lvl] > levelOrder[highestRiskLevel]) {
            highestRiskLevel = lvl;
          }
        }

        const priorityLevel =
          computed.overallScore >= 70
            ? "High"
            : computed.overallScore >= 40
              ? "Medium"
              : "Low";

        const assessmentStatus =
          risks.length === 0
            ? "insufficient_data"
            : acceptedRisks.length > 0 && verifiedEvidenceCount > 0
              ? "assessed"
              : "pending_review";

        const lastAssessmentDate = Math.max(
          project.initialRiskAnalysisUpdatedAt ?? 0,
          project.updatedAt ?? 0,
          ...risks.map((r: any) => r.updatedAt ?? 0),
        );

        return {
          ...computed,
          location: formatUniqueLocation(project),
          category: project.category ?? "Uncategorized",
          publicationStatus: project.publicationStatus,
          priorityScore: computed.overallScore,
          priorityLevel,
          riskLevel: highestRiskLevel,
          identifiedRisksCount: risks.length,
          acceptedRisksCount: acceptedRisks.length,
          pendingRisksCount: pendingRisks.length,
          verifiedEvidenceCount,
          pendingEvidenceCount,
          citizenFeedbackCount: feedback.length,
          historicalMatchesCount: historicalRels.length,
          lastAssessmentDate,
          assessmentStatus,
        };
      }),
    );

    rows.sort((a, b) => b.priorityScore - a.priorityScore);
    const ranked = rows.map((r, idx) => ({ ...r, rank: idx + 1 }));

    return {
      projects: ranked,
      total: ranked.length,
      generatedAt: Date.now(),
    };
  },
});
import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { authComponent } from "./auth";
import { normalizeEvidenceReference } from "./evidenceReferences";

type AppUser = {
  authId: string;
  name: string;
  email: string;
  role: "admin" | "department_admin" | "project_manager" | "analyst" | "citizen";
  verificationStatus: "unverified" | "verified";
  isBlocked: boolean;
  registrationCompleted: boolean;
  createdAt: number;
};

async function getRelationshipEvidence(
  ctx: any,
  relationship: any,
  entityId: string,
) {
  const reference = normalizeEvidenceReference(
    ctx.db,
    String(relationship.evidenceRef),
  );
  if (!reference) return null;

  let evidence: any;
  if (reference.table === "documents") {
    evidence = await ctx.db.get("documents", reference.id);
  } else if (reference.table === "citizen_feedback") {
    evidence = await ctx.db.get("citizen_feedback", reference.id);
  } else {
    evidence = await ctx.db.get("historical_evidence", reference.id);
  }

  return evidence
    ? {
        entityId,
        relationship,
        evidence,
        evidenceSourceType: reference.table,
      }
    : null;
}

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

  if (project.ownerId === currentUser.authId) return "owner";

  const membership = (await db
    .query("project_members")
    .withIndex("project_user", (q: any) =>
      q.eq("projectId", projectId).eq("userId", currentUser.authId),
    )
    .first()) as any;

  return membership?.role ?? "none";
}

function requireProjectEditor(
  accessLevel: "owner" | "editor" | "viewer" | "none",
) {
  if (accessLevel !== "owner" && accessLevel !== "editor") {
    throw new Error("Unauthorized: Project editor access required");
  }
}

// Helper to validate confidence is in range [0, 1]
function validateConfidence(confidence: number | undefined): boolean {
  if (confidence === undefined) return true;
  return confidence >= 0 && confidence <= 1;
}

export const createEntity = mutation({
  args: {
    projectId: v.id("projects"),
    entityType: v.union(
      v.literal("activity"),
      v.literal("stakeholder"),
      v.literal("location"),
      v.literal("receptor"),
      v.literal("infrastructure_type"),
      v.literal("impact"),
      v.literal("mitigation"),
      v.literal("project_type"),
      v.literal("affected_community"),
      v.literal("risk_factor"),
      v.literal("citizen_concern"),
      v.literal("historical_incident"),
    ),
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );

    requireProjectEditor(accessLevel);

    const now = Date.now();

    const entityId = await ctx.db.insert("graph_entities", {
      projectId: args.projectId,
      entityType: args.entityType,
      name: args.name,
      description: args.description,
      createdAt: now,
      createdBy: currentUser.authId,
    });

    return { entityId };
  },
});

export const createRelationship = mutation({
  args: {
    projectId: v.id("projects"),
    sourceType: v.union(
      v.literal("entity"),
      v.literal("project"),
      v.literal("historical_case"),
    ),
    sourceId: v.union(
      v.id("graph_entities"),
      v.id("projects"),
      v.id("historical_evidence"),
    ),
    targetType: v.union(
      v.literal("entity"),
      v.literal("project"),
      v.literal("historical_case"),
    ),
    targetId: v.union(
      v.id("graph_entities"),
      v.id("projects"),
      v.id("historical_evidence"),
    ),
    relationshipType: v.union(
      v.literal("HAS_ACTIVITY"),
      v.literal("LOCATED_IN"),
      v.literal("AFFECTS"),
      v.literal("MAY_IMPACT"),
      v.literal("SUPPORTED_BY"),
      v.literal("RELATED_TO"),
      v.literal("ADDRESSES"),
      v.literal("HAS_RISK"),
      v.literal("ASSOCIATED_WITH"),
      v.literal("REPORTS"),
      v.literal("CONTRIBUTES_TO"),
      v.literal("MITIGATED_BY"),
      v.literal("OCCURRED_IN"),
    ),
    // Evidence references
    documentId: v.optional(v.id("documents")),
    feedbackId: v.optional(v.id("citizen_feedback")),
    evidenceId: v.optional(v.id("historical_evidence")),
    sourcePassage: v.optional(v.string()),
    evidenceType: v.union(
      v.literal("verified_fact"),
      v.literal("reported_concern"),
      v.literal("inferred_relationship"),
      v.literal("unverified_hypothesis"),
    ),
    confidence: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );

    requireProjectEditor(accessLevel);

    // Validate confidence is in valid range
    if (!validateConfidence(args.confidence)) {
      throw new Error("Confidence must be between 0 and 1");
    }

    if (args.sourceType === "entity") {
      const sourceEntity = await ctx.db.get("graph_entities", args.sourceId);
      if (!sourceEntity) {
        throw new Error("Source entity not found");
      }
      if (sourceEntity.projectId !== args.projectId) {
        throw new Error("Source entity does not belong to this project");
      }
    } else if (args.sourceType === "project") {
      const sourceProject = await ctx.db.get("projects", args.sourceId);
      if (!sourceProject) {
        throw new Error("Source project not found");
      }
      if (args.sourceId !== args.projectId) {
        throw new Error("Source project must match projectId");
      }
    } else if (args.sourceType === "historical_case") {
      const sourceHistorical = await ctx.db.get(
        "historical_evidence",
        args.sourceId,
      );
      if (!sourceHistorical) {
        throw new Error("Source historical evidence not found");
      }
    }

    // Validate targetId matches targetType
    if (args.targetType === "entity") {
      const targetEntity = await ctx.db.get("graph_entities", args.targetId);
      if (!targetEntity) {
        throw new Error("Target entity not found");
      }
      if (targetEntity.projectId !== args.projectId) {
        throw new Error("Target entity does not belong to this project");
      }
    } else if (args.targetType === "project") {
      const targetProject = await ctx.db.get("projects", args.targetId);
      if (!targetProject) {
        throw new Error("Target project not found");
      }
      if (args.targetId !== args.projectId) {
        throw new Error("Target project must match projectId");
      }
    } else if (args.targetType === "historical_case") {
      const targetHistorical = await ctx.db.get(
        "historical_evidence",
        args.targetId,
      );
      if (!targetHistorical) {
        throw new Error("Target historical evidence not found");
      }
    }

    const evidenceRefs = [
      args.documentId,
      args.feedbackId,
      args.evidenceId,
    ].filter(Boolean);
    const evidenceRef = args.documentId ?? args.feedbackId ?? args.evidenceId;
    if (evidenceRefs.length !== 1 || !evidenceRef) {
      throw new Error("Exactly one evidence reference is required");
    }

    // Validate evidence belongs to same project
    let derivedEvidenceType:
      | "verified_fact"
      | "reported_concern"
      | "inferred_relationship"
      | "unverified_hypothesis";
    if (args.documentId) {
      const evidence = await ctx.db.get("documents", args.documentId);
      if (!evidence) throw new Error("Document evidence not found");
      if (evidence.projectId !== args.projectId) {
        throw new Error("Document does not belong to this project");
      }
      const verification = await ctx.db
        .query("evidence_verifications")
        .withIndex("by_evidence", (q: any) =>
          q.eq("evidenceRef", args.documentId),
        )
        .first();
      derivedEvidenceType = verification
        ? "verified_fact"
        : "inferred_relationship";
    } else if (args.feedbackId) {
      const evidence = await ctx.db.get("citizen_feedback", args.feedbackId);
      if (!evidence) throw new Error("Feedback evidence not found");
      if (evidence.projectId !== args.projectId) {
        throw new Error("Feedback does not belong to this project");
      }
      derivedEvidenceType = "reported_concern";
    } else {
      if (!args.evidenceId) {
        throw new Error("Historical evidence reference is required");
      }
      const evidence = await ctx.db.get("historical_evidence", args.evidenceId);
      if (!evidence) throw new Error("Historical evidence not found");
      derivedEvidenceType = "unverified_hypothesis";
    }

    if (
      args.targetType === "historical_case" &&
      (args.sourceType !== "project" ||
        args.sourceId !== args.projectId ||
        args.relationshipType !== "RELATED_TO" ||
        args.evidenceId !== args.targetId)
    ) {
      throw new Error(
        "Historical evidence must be linked from this project using RELATED_TO",
      );
    }

    const now = Date.now();

    const relationshipId = await ctx.db.insert("graph_relationships", {
      projectId: args.projectId,
      sourceType: args.sourceType,
      sourceId: args.sourceId,
      targetType: args.targetType,
      targetId: args.targetId,
      relationshipType: args.relationshipType,
      evidenceRef: evidenceRef,
      sourcePassage: args.sourcePassage,
      evidenceType: derivedEvidenceType,
      // Historical analogue link confidence is a heuristic cap, not a calibrated probability.
      confidence:
        args.evidenceId !== undefined
          ? Math.min(args.confidence ?? 0.35, 0.35)
          : args.confidence,
      createdBy: currentUser.authId,
      createdAt: now,
    });

    return { relationshipId };
  },
});

export const getEntity = query({
  args: { entityId: v.id("graph_entities") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const entity = await ctx.db.get(args.entityId);
    if (!entity) throw new Error("Entity not found");

    const accessLevel = await checkProjectAccess(
      ctx,
      entity.projectId,
      currentUser,
    );

    if (accessLevel === "none") {
      throw new Error("Unauthorized: Project access required");
    }

    return entity;
  },
});

export const listProjectEntities = query({
  args: {
    projectId: v.id("projects"),
    entityType: v.optional(
      v.union(
        v.literal("activity"),
        v.literal("stakeholder"),
        v.literal("location"),
        v.literal("receptor"),
        v.literal("infrastructure_type"),
        v.literal("impact"),
        v.literal("mitigation"),
      ),
    ),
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

    let entities = await ctx.db
      .query("graph_entities")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    if (args.entityType) {
      entities = entities.filter((e: any) => e.entityType === args.entityType);
    }

    return entities;
  },
});

export const getEntityRelationships = query({
  args: {
    entityId: v.id("graph_entities"),
    includeEvidence: v.optional(v.boolean()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    // Get entity to check project access
    const entity = await ctx.db.get(args.entityId);
    if (!entity) throw new Error("Entity not found");

    const accessLevel = await checkProjectAccess(
      ctx,
      entity.projectId,
      currentUser,
    );
    if (accessLevel === "none")
      throw new Error("Unauthorized: Project access required");

    // Get relationships where entity is source
    const sourceRelationships = await ctx.db
      .query("graph_relationships")
      .withIndex("by_source", (q: any) => q.eq("sourceId", args.entityId))
      .collect();

    // Get relationships where entity is target
    const targetRelationships = await ctx.db
      .query("graph_relationships")
      .withIndex("by_target", (q: any) => q.eq("targetId", args.entityId))
      .collect();

    if (!args.includeEvidence) {
      return {
        outgoing: sourceRelationships,
        incoming: targetRelationships,
      };
    }

    // Fetch evidence for each relationship
    const outgoingWithEvidence = await Promise.all(
      sourceRelationships.map(async (rel: any) => {
        let evidence = null;
        if (rel.evidenceRef) {
          evidence = await ctx.db.get(rel.evidenceRef as any);
        }
        return { ...rel, evidence };
      }),
    );

    const incomingWithEvidence = await Promise.all(
      targetRelationships.map(async (rel: any) => {
        let evidence = null;
        if (rel.evidenceRef) {
          evidence = await ctx.db.get(rel.evidenceRef as any);
        }
        return { ...rel, evidence };
      }),
    );

    return {
      outgoing: outgoingWithEvidence,
      incoming: incomingWithEvidence,
    };
  },
});

export const getEvidenceForRelationship = query({
  args: { relationshipId: v.id("graph_relationships") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const relationship = await ctx.db.get(args.relationshipId);
    if (!relationship) throw new Error("Relationship not found");

    const accessLevel = await checkProjectAccess(
      ctx,
      relationship.projectId,
      currentUser,
    );
    if (accessLevel === "none")
      throw new Error("Unauthorized: Project access required");

    let evidence = null;
    if (relationship.evidenceRef) {
      evidence = await ctx.db.get(relationship.evidenceRef as any);
    }

    return {
      relationship,
      evidence,
      sourcePassage: relationship.sourcePassage,
      evidenceType: relationship.evidenceType,
      confidence: relationship.confidence,
    };
  },
});

export const findEntitiesByEvidence = query({
  args: {
    projectId: v.id("projects"),
    documentId: v.optional(v.id("documents")),
    feedbackId: v.optional(v.id("citizen_feedback")),
    evidenceId: v.optional(v.id("historical_evidence")),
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

    const evidenceRef = args.documentId ?? args.feedbackId ?? args.evidenceId;
    if (!evidenceRef) return [];

    const relationships = await ctx.db
      .query("graph_relationships")
      .withIndex("by_evidence", (q: any) => q.eq("evidenceRef", evidenceRef))
      .collect();

    // Get all linked entities
    const entityIds = new Set<string>();
    for (const rel of relationships) {
      if (rel.sourceType === "entity") {
        entityIds.add(rel.sourceId);
      }
      if (rel.targetType === "entity") {
        entityIds.add(rel.targetId);
      }
    }

    const entities = [];
    for (const id of entityIds) {
      const entity = await ctx.db.get(id);
      if (entity) entities.push(entity);
    }

    return entities;
  },
});

export const getImpactTrace = query({
  args: {
    projectId: v.id("projects"),
    impactId: v.id("graph_entities"),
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

    // Verify this is an impact entity
    const impact = await ctx.db.get(args.impactId);
    if (!impact) throw new Error("Impact not found");
    if (impact.entityType !== "impact")
      throw new Error("Entity is not an impact");
    if (impact.projectId !== args.projectId) {
      throw new Error("Impact does not belong to this project");
    }

    // Find AFFECTS or MAY_IMPACT relationships pointing to this impact
    const incoming = await ctx.db
      .query("graph_relationships")
      .withIndex("by_target", (q: any) => q.eq("targetId", args.impactId))
      .collect();

    const affecting = incoming.filter(
      (rel: any) =>
        rel.relationshipType === "AFFECTS" ||
        rel.relationshipType === "MAY_IMPACT",
    );

    // Get source entities
    const sources = [];
    for (const rel of affecting) {
      if (rel.sourceType === "entity") {
        const source = await ctx.db.get(rel.sourceId);
        if (source) {
          sources.push({
            entity: source,
            relationship: rel,
          });
        }
      }
    }

    // Get SUPPORTED_BY relationships for evidence
    const supporting = await ctx.db
      .query("graph_relationships")
      .withIndex("by_source", (q: any) => q.eq("sourceId", args.impactId))
      .collect();

    const evidenceBacking = supporting.filter(
      (rel: any) => rel.relationshipType === "SUPPORTED_BY",
    );

    const evidence = [];
    for (const rel of evidenceBacking) {
      let ev = null;
      if (rel.evidenceRef) {
        ev = await ctx.db.get(rel.evidenceRef as any);
      }
      evidence.push({ relationship: rel, evidence: ev });
    }

    return {
      impact,
      affectingEntities: sources,
      supportingEvidence: evidence,
    };
  },
});

// Get project relationships (HAS_ACTIVITY)
export const getProjectActivities = query({
  args: {
    projectId: v.id("projects"),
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

    // Find HAS_ACTIVITY relationships where project is source
    const relationships = await ctx.db
      .query("graph_relationships")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    const activities = relationships
      .filter((rel: any) => rel.relationshipType === "HAS_ACTIVITY")
      .filter((rel: any) => rel.sourceType === "project")
      .map((rel: any) => ({
        relationship: rel,
        activity: rel.targetType === "entity" ? ctx.db.get(rel.targetId) : null,
      }));

    return { relationships: activities };
  },
});

// Get historical cases related to a project
export const getHistoricalCases = query({
  args: {
    projectId: v.id("projects"),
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

    // Find RELATED_TO relationships where project is source and target is historical_case
    const relationships = await ctx.db
      .query("graph_relationships")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    const historicalCases = await Promise.all(
      relationships
        .filter((rel: any) => rel.relationshipType === "RELATED_TO")
        .filter((rel: any) => rel.targetType === "historical_case")
        .map(async (rel: any) => ({
          relationship: rel,
          historicalCase: await ctx.db.get(rel.targetId),
        }))
    );

    return { relationships: historicalCases };
  },
});

// Get historical cases grouped by category for concern prioritization
export const getHistoricalCasesByCategory = query({
  args: {
    projectId: v.id("projects"),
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

    // Find historical cases with related categories
    const relationships = await ctx.db
      .query("graph_relationships")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    // Group by category
    const categoryMap = new Map<string, any[]>();

    for (const rel of relationships) {
      if (rel.relationshipType === "RELATED_TO" && rel.targetType === "historical_case") {
        const historicalId = rel.targetId;
        const historical = await ctx.db.get("historical_evidence", historicalId);

        if (historical && historical.relatedCategories) {
          for (const cat of historical.relatedCategories) {
            if (!categoryMap.has(cat)) {
              categoryMap.set(cat, []);
            }
            categoryMap.get(cat)!.push({
              _id: historical._id,
              title: historical.title,
              source: historical.source,
              relatedCategories: historical.relatedCategories,
              infrastructureTypes: historical.infrastructureTypes,
              date: historical.date,
              evidenceRef: historicalId,
              relationshipId: rel._id,
            });
          }
        }
      }
    }

    return {
      byCategory: Object.fromEntries(categoryMap),
      categories: Array.from(categoryMap.keys()),
    };
  },
});

// ============================================================
// Task 3C: Missing Connections for Knowledge Graph Workflow
// ============================================================

/**
 * Link a project to relevant historical PAIMANA evidence.
 * Creates a RELATED_TO relationship from project to historical_case.
 * Evidence provenance is HISTORICAL_ANALOG.
 */
export const linkProjectToHistoricalEvidence = mutation({
  args: {
    projectId: v.id("projects"),
    historicalEvidenceId: v.id("historical_evidence"),
    confidence: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );

    requireProjectEditor(accessLevel);

    // Verify historical evidence exists
    const historical = await ctx.db.get("historical_evidence", args.historicalEvidenceId);
    if (!historical) throw new Error("Historical evidence not found");
    if (!validateConfidence(args.confidence)) {
      throw new Error("Confidence must be between 0 and 1");
    }

    // Check if relationship already exists (idempotent)
    const existing = await ctx.db
      .query("graph_relationships")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .filter((q: any) =>
        q.and(
          q.eq(q.field("relationshipType"), "RELATED_TO"),
          q.eq(q.field("targetType"), "historical_case"),
          q.eq(q.field("targetId"), args.historicalEvidenceId)
        )
      )
      .first();

    if (existing) {
      return { relationshipId: existing._id, alreadyExists: true };
    }

    const now = Date.now();
    const relationshipId = await ctx.db.insert("graph_relationships", {
      projectId: args.projectId,
      sourceType: "project",
      sourceId: args.projectId,
      targetType: "historical_case",
      targetId: args.historicalEvidenceId,
      relationshipType: "RELATED_TO",
      evidenceRef: args.historicalEvidenceId,
      sourcePassage: `Manually linked as an unverified historical analogue: ${historical.title}${args.notes ? `. ${args.notes}` : ""}`,
      evidenceType: "inferred_relationship",
      // This fixed value marks an unverified analogue; it is not a calibrated probability.
      confidence: Math.min(args.confidence ?? 0.35, 0.35),
      createdBy: currentUser.authId,
      createdAt: now,
    });

    return { relationshipId, alreadyExists: false };
  },
});

/**
 * Find relevant historical evidence for a project based on:
 * - Infrastructure type matching
 * - Category matching
 * - Geographic/state matching (via content search)
 * Returns matching historical evidence with scores.
 */
export const findRelevantHistoricalEvidence = query({
  args: {
    projectId: v.id("projects"),
    infrastructureType: v.optional(v.string()),
    category: v.optional(v.string()),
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

    // Get project details
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    // Build query for historical evidence
    let evidence = await ctx.db
      .query("historical_evidence")
      .collect();

    // Filter by infrastructure type if specified
    if (args.infrastructureType) {
      evidence = evidence.filter((e: any) =>
        e.infrastructureTypes?.includes(args.infrastructureType)
      );
    } else if (project.description) {
      // Infer from project description
      const desc = project.description.toLowerCase();
      const infraTypes: string[] = [];
      if (desc.includes("rail") || desc.includes("metro") || desc.includes("train")) infraTypes.push("railway");
      if (desc.includes("road") || desc.includes("highway")) infraTypes.push("road_highway");
      if (desc.includes("power") || desc.includes("transmission")) infraTypes.push("power_transmission");
      if (desc.includes("water") || desc.includes("sewerage")) infraTypes.push("water_supply");
      if (infraTypes.length > 0) {
        evidence = evidence.filter((e: any) =>
          e.infrastructureTypes?.some((t: string) => infraTypes.includes(t))
        );
      }
    }

    // Filter by category if specified
    if (args.category) {
      evidence = evidence.filter((e: any) =>
        e.relatedCategories?.includes(args.category)
      );
    }

    // Score and sort by relevance
    const scored = evidence.map((e: any) => {
      let score = 0;
      if (args.infrastructureType && e.infrastructureTypes?.includes(args.infrastructureType)) score += 3;
      if (args.category && e.relatedCategories?.includes(args.category)) score += 2;
      if (e.infrastructureTypes?.length > 0) score += 1;
      if (e.relatedCategories?.length > 0) score += 1;
      return { evidence: e, score };
    });

    scored.sort((a: any, b: any) => b.score - a.score);

    const limit = args.limit ?? 20;
    return scored.slice(0, limit).map((s: any) => s.evidence);
  },
});

/**
 * Get all historical evidence linked to a project via RELATED_TO relationships.
 */
export const getProjectHistoricalEvidence = query({
  args: {
    projectId: v.id("projects"),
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

    const relationships = await ctx.db
      .query("graph_relationships")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .filter((q: any) =>
        q.and(
          q.eq(q.field("relationshipType"), "RELATED_TO"),
          q.eq(q.field("targetType"), "historical_case")
        )
      )
      .collect();

    const historicalCases = await Promise.all(
      relationships.map(async (rel: any) => {
        const historical = await ctx.db.get("historical_evidence", rel.targetId);
        return historical ? {
          relationship: rel,
          historicalCase: historical,
        } : null;
      })
    );

    return {
      relationships: historicalCases.filter(Boolean),
    };
  },
});

/**
 * Link a document to project entities (creates evidence-backed relationships).
 * Uses DOCUMENTED evidence provenance.
 */
export const linkDocumentToEntities = mutation({
  args: {
    projectId: v.id("projects"),
    documentId: v.id("documents"),
    entityLinks: v.array(v.object({
      entityId: v.id("graph_entities"),
      relationshipType: v.union(
        v.literal("HAS_ACTIVITY"),
        v.literal("LOCATED_IN"),
        v.literal("AFFECTS"),
        v.literal("MAY_IMPACT"),
        v.literal("SUPPORTED_BY"),
        v.literal("ADDRESSES"),
      ),
      sourcePassage: v.optional(v.string()),
      confidence: v.optional(v.number()),
    })),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );

    requireProjectEditor(accessLevel);

    // Verify document belongs to project
    const document = await ctx.db.get("documents", args.documentId);
    if (!document) throw new Error("Document not found");
    if (document.projectId !== args.projectId) {
      throw new Error("Document does not belong to this project");
    }
    if (args.entityLinks.some((link: any) => !validateConfidence(link.confidence))) {
      throw new Error("Confidence must be between 0 and 1");
    }

    const now = Date.now();
    const results: Array<{ entityId: string; relationshipId: string; action: string }> = [];

    for (const link of args.entityLinks) {
      const entity = await ctx.db.get("graph_entities", link.entityId);
      if (!entity) {
        results.push({ entityId: link.entityId, relationshipId: "", action: "entity not found" });
        continue;
      }
      if (entity.projectId !== args.projectId) {
        results.push({ entityId: link.entityId, relationshipId: "", action: "entity belongs to different project" });
        continue;
      }

      // Determine source/target based on relationship type
      let sourceType: "project" | "entity";
      let sourceId: string;
      let targetType: "entity" | "project";
      let targetId: string;

      if (link.relationshipType === "HAS_ACTIVITY") {
        sourceType = "project";
        sourceId = args.projectId;
        targetType = "entity";
        targetId = link.entityId;
      } else if (link.relationshipType === "LOCATED_IN") {
        sourceType = "entity";
        sourceId = link.entityId;
        targetType = "project";
        targetId = args.projectId;
      } else {
        sourceType = "project";
        sourceId = args.projectId;
        targetType = "entity";
        targetId = link.entityId;
      }

      // Check for existing relationship (idempotent)
      const existing = await ctx.db
        .query("graph_relationships")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .filter((q: any) =>
          q.and(
            q.eq(q.field("sourceType"), sourceType),
            q.eq(q.field("sourceId"), sourceId),
            q.eq(q.field("targetType"), targetType),
            q.eq(q.field("targetId"), targetId),
            q.eq(q.field("relationshipType"), link.relationshipType),
            q.eq(q.field("evidenceRef"), args.documentId)
          )
        )
        .first();

      if (existing) {
        results.push({ entityId: link.entityId, relationshipId: existing._id, action: "already exists" });
        continue;
      }

      const relationshipId = await ctx.db.insert("graph_relationships", {
        projectId: args.projectId,
        sourceType,
        sourceId,
        targetType,
        targetId,
        relationshipType: link.relationshipType,
        evidenceRef: args.documentId,
        sourcePassage: link.sourcePassage ?? `Document evidence: ${document.fileName}`,
        evidenceType: "inferred_relationship",
        confidence: Math.min(link.confidence ?? 0.6, 0.6),
        createdBy: currentUser.authId,
        createdAt: now,
      });

      results.push({ entityId: link.entityId, relationshipId, action: "created" });
    }

    return { results };
  },
});

/**
 * Link citizen feedback to entities and create evidence-backed relationships.
 * Uses CITIZEN_VOICE evidence provenance.
 */
export const linkFeedbackToEntities = mutation({
  args: {
    projectId: v.id("projects"),
    feedbackId: v.id("citizen_feedback"),
    entityLinks: v.array(v.object({
      entityId: v.id("graph_entities"),
      relationshipType: v.union(
        v.literal("HAS_ACTIVITY"),
        v.literal("LOCATED_IN"),
        v.literal("AFFECTS"),
        v.literal("MAY_IMPACT"),
        v.literal("SUPPORTED_BY"),
        v.literal("ADDRESSES"),
      ),
      sourcePassage: v.optional(v.string()),
      confidence: v.optional(v.number()),
    })),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    const accessLevel = await checkProjectAccess(
      ctx,
      args.projectId,
      currentUser,
    );

    requireProjectEditor(accessLevel);

    // Verify feedback belongs to project
    const feedback = await ctx.db.get("citizen_feedback", args.feedbackId);
    if (!feedback) throw new Error("Feedback not found");
    if (feedback.projectId !== args.projectId) {
      throw new Error("Feedback does not belong to this project");
    }
    if (args.entityLinks.some((link: any) => !validateConfidence(link.confidence))) {
      throw new Error("Confidence must be between 0 and 1");
    }

    const now = Date.now();
    const results: Array<{ entityId: string; relationshipId: string; action: string }> = [];

    for (const link of args.entityLinks) {
      const entity = await ctx.db.get("graph_entities", link.entityId);
      if (!entity) {
        results.push({ entityId: link.entityId, relationshipId: "", action: "entity not found" });
        continue;
      }
      if (entity.projectId !== args.projectId) {
        results.push({ entityId: link.entityId, relationshipId: "", action: "entity belongs to different project" });
        continue;
      }

      // Determine source/target based on relationship type
      let sourceType: "project" | "entity";
      let sourceId: string;
      let targetType: "entity" | "project";
      let targetId: string;

      if (link.relationshipType === "HAS_ACTIVITY") {
        sourceType = "project";
        sourceId = args.projectId;
        targetType = "entity";
        targetId = link.entityId;
      } else if (link.relationshipType === "LOCATED_IN") {
        sourceType = "entity";
        sourceId = link.entityId;
        targetType = "project";
        targetId = args.projectId;
      } else {
        sourceType = "project";
        sourceId = args.projectId;
        targetType = "entity";
        targetId = link.entityId;
      }

      // Check for existing relationship (idempotent)
      const existing = await ctx.db
        .query("graph_relationships")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .filter((q: any) =>
          q.and(
            q.eq(q.field("sourceType"), sourceType),
            q.eq(q.field("sourceId"), sourceId),
            q.eq(q.field("targetType"), targetType),
            q.eq(q.field("targetId"), targetId),
            q.eq(q.field("relationshipType"), link.relationshipType),
            q.eq(q.field("evidenceRef"), args.feedbackId)
          )
        )
        .first();

      if (existing) {
        results.push({ entityId: link.entityId, relationshipId: existing._id, action: "already exists" });
        continue;
      }

      const relationshipId = await ctx.db.insert("graph_relationships", {
        projectId: args.projectId,
        sourceType,
        sourceId,
        targetType,
        targetId,
        relationshipType: link.relationshipType,
        evidenceRef: args.feedbackId,
        sourcePassage: link.sourcePassage ?? `Citizen feedback: ${feedback.content.slice(0, 200)}`,
        evidenceType: "reported_concern",
        confidence: link.confidence ?? 0.6,
        createdBy: currentUser.authId,
        createdAt: now,
      });

      results.push({ entityId: link.entityId, relationshipId, action: "created" });
    }

    return { results };
  },
});

/**
 * Get all evidence (documents, feedback, historical) linked to a project's knowledge graph.
 * Returns consolidated view of evidence traceability.
 */
export const getProjectEvidenceTraceability = query({
  args: {
    projectId: v.id("projects"),
    entityType: v.optional(v.string()),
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

    // Get all relationships for this project
    const relationships = await ctx.db
      .query("graph_relationships")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    // Filter by entity type if specified
    let filteredRels = relationships;
    if (args.entityType) {
      const entityIds = await ctx.db
        .query("graph_entities")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .filter((q: any) => q.eq(q.field("entityType"), args.entityType))
        .collect();
      const idSet = new Set(entityIds.map((e: any) => e._id));
      filteredRels = relationships.filter((rel: any) =>
        (rel.sourceType === "entity" && idSet.has(rel.sourceId)) ||
        (rel.targetType === "entity" && idSet.has(rel.targetId))
      );
    }

    // Collect evidence references by type
    const evidenceByType = {
      DOCUMENTED: [] as any[],
      CITIZEN_VOICE: [] as any[],
      HISTORICAL_ANALOG: [] as any[],
      PATTERN_INFERRED: [] as any[],
    };

    for (const rel of filteredRels) {
      if (rel.evidenceRef) {
        const item = await getRelationshipEvidence(ctx, rel, "");
        if (item) {
          const provenance =
            item.evidenceSourceType === "documents"
              ? "DOCUMENTED"
              : item.evidenceSourceType === "citizen_feedback"
                ? "CITIZEN_VOICE"
                : "HISTORICAL_ANALOG";
          evidenceByType[provenance].push({
            relationshipId: rel._id,
            relationshipType: rel.relationshipType,
            evidence: {
              _id: item.evidence._id,
              ...(item.evidenceSourceType === "documents"
                ? {
                    fileName: item.evidence.fileName,
                    documentType: item.evidence.documentType,
                  }
                : {}),
              ...(item.evidenceSourceType === "citizen_feedback"
                ? {
                    content: item.evidence.content.slice(0, 200),
                    category: item.evidence.category,
                  }
                : {}),
              ...(item.evidenceSourceType === "historical_evidence"
                ? {
                    title: item.evidence.title,
                    source: item.evidence.source,
                    relatedCategories: item.evidence.relatedCategories,
                  }
                : {}),
            },
            sourcePassage: rel.sourcePassage,
            evidenceType: rel.evidenceType,
            confidence: rel.confidence,
            createdAt: rel.createdAt,
          });
        }
      }
    }

    return {
      projectId: args.projectId,
      relationships: filteredRels,
      evidenceTraceability: evidenceByType,
      summary: {
        DOCUMENTED: evidenceByType.DOCUMENTED.length,
        CITIZEN_VOICE: evidenceByType.CITIZEN_VOICE.length,
        HISTORICAL_ANALOG: evidenceByType.HISTORICAL_ANALOG.length,
        PATTERN_INFERRED: evidenceByType.PATTERN_INFERRED.length,
        total: relationships.length,
      },
    };
  },
});

export const getProjectStakeholderAnalysis = query({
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

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    const [
      entities,
      relationships,
      feedback,
      documents,
      risks,
    ] = await Promise.all([
      ctx.db
        .query("graph_entities")
        .withIndex("by_project", (q: any) =>
          q.eq("projectId", args.projectId),
        )
        .collect(),
      ctx.db
        .query("graph_relationships")
        .withIndex("by_project", (q: any) =>
          q.eq("projectId", args.projectId),
        )
        .collect(),
      ctx.db
        .query("citizen_feedback")
        .withIndex("by_project", (q: any) =>
          q.eq("projectId", args.projectId),
        )
        .collect(),
      ctx.db
        .query("documents")
        .withIndex("by_project", (q: any) =>
          q.eq("projectId", args.projectId),
        )
        .collect(),
      ctx.db
        .query("risks")
        .withIndex("by_project", (q: any) =>
          q.eq("projectId", args.projectId),
        )
        .collect(),
    ]);

    const components = entities.filter(
      (entity: any) =>
        entity.entityType === "infrastructure_type",
    );
    const stakeholders = entities.filter(
      (entity: any) => entity.entityType === "stakeholder",
    );

    const concernCounts: Record<string, number> = {};
    for (const item of feedback) {
      if (item.category) {
        concernCounts[item.category] =
          (concernCounts[item.category] ?? 0) + 1;
      }
    }

    const historicalIds = new Set<string>();
    for (const relationship of relationships) {
      if (relationship.targetType === "historical_case") {
        historicalIds.add(relationship.targetId);
      }
      if (relationship.sourceType === "historical_case") {
        historicalIds.add(relationship.sourceId);
      }
    }
    const historicalEvidence = [];
    for (const id of historicalIds) {
      const record = await ctx.db.get("historical_evidence", id);
      if (record) historicalEvidence.push(record);
    }

    const mitigations = [];
    for (const risk of risks) {
      const candidates = await ctx.db
        .query("risk_mitigations")
        .withIndex("by_risk", (q: any) => q.eq("riskId", risk._id))
        .collect();
      mitigations.push(...candidates);
    }

    const unverifiedAssumptions = relationships
      .filter(
        (relationship: any) =>
          relationship.evidenceType === "inferred_relationship" ||
          relationship.evidenceType === "unverified_hypothesis",
      )
      .map((relationship: any) => ({
        relationshipId: relationship._id,
        relationshipType: relationship.relationshipType,
        evidenceType: relationship.evidenceType,
        sourcePassage: relationship.sourcePassage,
      }));

    return {
      project: {
        _id: project._id,
        name: project.name,
        description: project.description,
        status: project.status,
        publicationStatus: project.publicationStatus,
      },
      components,
      concernCategories: concernCounts,
      stakeholders,
      supportingFeedback: feedback.map((item: any) => ({
        _id: item._id,
        content: item.content.slice(0, 500),
        category: item.category,
        confidence: item.confidence,
        processingStatus: item.processingStatus,
        verificationStatus: item.verificationStatus,
      })),
      supportingDocuments: documents.map((document: any) => ({
        _id: document._id,
        fileName: document.fileName,
        documentType: document.documentType,
        verificationStatus: document.verificationStatus,
        processingStatus: document.processingStatus,
      })),
      historicalEvidence: historicalEvidence.map((record: any) => ({
        _id: record._id,
        title: record.title,
        source: record.source,
        provenance: "HISTORICAL_ANALOG",
      })),
      risks,
      mitigations,
      graphRelationships: relationships,
      unverifiedAssumptions,
      recommendedReviewAreas: risks
        .filter((risk: any) => risk.status === "PENDING_REVIEW")
        .map((risk: any) => ({
          riskId: risk._id,
          title: risk.title,
          riskLevel: risk.riskLevel,
          reason: "Official review is required for evidence and risk status",
        })),
    };
  },
});

/**
 * Get risk evidence through the Knowledge Graph.
 * Traverses relationships from risks to evidence sources.
 */
export const getRiskEvidenceThroughGraph = query({
  args: {
    projectId: v.id("projects"),
    riskId: v.id("risks"),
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

    // Get risk
    const risk = await ctx.db.get("risks", args.riskId);
    if (!risk) throw new Error("Risk not found");
    if (risk.projectId !== args.projectId) throw new Error("Risk does not belong to this project");

    // Get evidence items directly from risk
    const evidenceItems = await ctx.db
      .query("evidence_items")
      .withIndex("by_risk", (q: any) => q.eq("riskId", args.riskId))
      .collect();

    // Get related entities from risk
    const entityIds = [
      risk.entityId,
      risk.stakeholderId,
      risk.locationId,
    ].filter(Boolean) as string[];

    // Get graph relationships for these entities
    const graphEvidence: any[] = [];
    for (const entityId of entityIds) {
      const relationships = await ctx.db
        .query("graph_relationships")
        .withIndex("by_source", (q: any) => q.eq("sourceId", entityId))
        .collect();

      for (const rel of relationships) {
        if (rel.evidenceRef) {
          const item = await getRelationshipEvidence(ctx, rel, entityId);
          if (item) graphEvidence.push(item);
        }
      }

      // Also check incoming relationships
      const incomingRels = await ctx.db
        .query("graph_relationships")
        .withIndex("by_target", (q: any) => q.eq("targetId", entityId))
        .collect();

      for (const rel of incomingRels) {
        if (rel.evidenceRef) {
          const item = await getRelationshipEvidence(ctx, rel, entityId);
          if (item) graphEvidence.push(item);
        }
      }
    }

    return {
      risk,
      directEvidence: evidenceItems,
      graphEvidence,
      combined: {
        DOCUMENTED: evidenceItems.filter((e: any) => e.evidenceType === "DOCUMENTED").length +
          graphEvidence.filter((g: any) => g.evidenceSourceType === "documents").length,
        CITIZEN_VOICE: evidenceItems.filter((e: any) => e.evidenceType === "CITIZEN_VOICE").length +
          graphEvidence.filter((g: any) => g.evidenceSourceType === "citizen_feedback").length,
        HISTORICAL_ANALOG: evidenceItems.filter((e: any) => e.evidenceType === "HISTORICAL_ANALOG").length +
          graphEvidence.filter((g: any) => g.evidenceSourceType === "historical_evidence").length,
        PATTERN_INFERRED: evidenceItems.filter((e: any) => e.evidenceType === "PATTERN_INFERRED").length,
      },
    };
  },
});

/**
 * Returns a bounded page so historical-link refreshes do not load every project
 * into one action invocation.
 */
export const getProjectsForHistoricalAutoLink = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, args) =>
    await ctx.db.query("projects").order("asc").paginate({
      numItems: 25,
      cursor: args.cursor,
    }),
});

export const autoLinkHistoricalEvidenceAcrossProjects = internalAction({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (
    ctx,
    args,
  ): Promise<{ processedProjects: number; done: boolean }> => {
    const page = await ctx.runQuery(
      internal.graph.getProjectsForHistoricalAutoLink,
      { cursor: args.cursor },
    );

    for (const project of page.page) {
      await ctx.runMutation(
        internal.graph.autoLinkHistoricalEvidenceToProjects,
        { projectId: project._id },
      );
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.graph.autoLinkHistoricalEvidenceAcrossProjects,
        { cursor: page.continueCursor },
      );
    }

    return { processedProjects: page.page.length, done: page.isDone };
  },
});

/**
 * Internal mutation to link historical evidence only when infrastructure and
 * state are explicitly supported by the project record.
 */
export const autoLinkHistoricalEvidenceToProjects = internalMutation({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx: any, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    // Get all historical evidence
    const historicalEvidence = await ctx.db
      .query("historical_evidence")
      .collect();

    const normalizeTerms = (value: string) =>
      value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/);
    const containsTerm = (text: string, term: string) => {
      const terms = normalizeTerms(text);
      const target = normalizeTerms(term);
      if (target.length === 0) return false;
      return terms.some((_, index) =>
        target.every((part, offset) => terms[index + offset] === part),
      );
    };
    const infrastructureAliases: Record<string, string[]> = {
      railway: ["railway", "rail", "metro", "train"],
      road_highway: ["road", "highway"],
      power_transmission: ["power", "transmission", "grid"],
      water_supply: ["water", "sewerage", "drainage"],
      gas_pipeline: ["gas", "pipeline"],
      mining_metallurgy: ["mine", "mining", "mineral", "steel"],
      industrial_corridor: ["industrial", "corridor", "cluster"],
      airport_aviation: ["airport", "aviation"],
      refinery_petrochemical: ["refinery", "petrochemical"],
    };
    const projectText = `${project.name || ""} ${project.description || ""}`;
    const projectAddress = project.location?.address || "";
    const now = Date.now();
    let linked = 0;
    let skipped = 0;

    // Match based on infrastructure types and categories
    for (const hist of historicalEvidence) {
      if (!hist.infrastructureTypes || hist.infrastructureTypes.length === 0) continue;

      const matchingInfrastructure = hist.infrastructureTypes.find((infra: string) =>
        (infrastructureAliases[infra] || []).some((alias) =>
          containsTerm(projectText, alias),
        ),
      );
      if (!matchingInfrastructure) continue;

      const stateMatch = hist.content.match(/^State:\s*([^\r\n]+)/im);
      const state = stateMatch?.[1]?.trim();
      if (
        !state ||
        state.toLowerCase() === "unknown" ||
        !containsTerm(projectAddress, state)
      ) {
        continue;
      }

      // Check if already linked
      const existing = await ctx.db
        .query("graph_relationships")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .filter((q: any) =>
          q.and(
            q.eq(q.field("relationshipType"), "RELATED_TO"),
            q.eq(q.field("targetType"), "historical_case"),
            q.eq(q.field("targetId"), hist._id)
          )
        )
        .first();

      if (existing) {
        skipped++;
        continue;
      }

      await ctx.db.insert("graph_relationships", {
        projectId: args.projectId,
        sourceType: "project",
        sourceId: args.projectId,
        targetType: "historical_case",
        targetId: hist._id,
        relationshipType: "RELATED_TO",
        evidenceRef: hist._id,
        sourcePassage: `Auto-linked by matching ${matchingInfrastructure} and state ${state}.`,
        evidenceType: "inferred_relationship",
        // This fixed value marks an unverified analogue; it is not a calibrated probability.
        confidence: 0.35,
        createdBy: "system:auto-link-historical-evidence",
        createdAt: now,
      });

      linked++;
    }

    return { linked, skipped };
  },
});

export const deleteEntity = mutation({
  args: { entityId: v.id("graph_entities") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const entity = await ctx.db.get(args.entityId);
    if (!entity) throw new Error("Entity not found");

    const accessLevel = await checkProjectAccess(
      ctx,
      entity.projectId,
      currentUser,
    );
    if (accessLevel !== "owner") {
      throw new Error("Unauthorized: Project owner access required");
    }

    // Delete all relationships pointing to this entity
    const outgoing = await ctx.db
      .query("graph_relationships")
      .withIndex("by_source", (q: any) => q.eq("sourceId", args.entityId))
      .collect();

    for (const rel of outgoing) {
      await ctx.db.delete(rel._id);
    }

    const incoming = await ctx.db
      .query("graph_relationships")
      .withIndex("by_target", (q: any) => q.eq("targetId", args.entityId))
      .collect();

    for (const rel of incoming) {
      await ctx.db.delete(rel._id);
    }

    await ctx.db.delete(args.entityId);

    return { success: true };
  },
});

export const deleteRelationship = mutation({
  args: { relationshipId: v.id("graph_relationships") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const relationship = await ctx.db.get(args.relationshipId);
    if (!relationship) throw new Error("Relationship not found");

    const accessLevel = await checkProjectAccess(
      ctx,
      relationship.projectId,
      currentUser,
    );
    if (accessLevel !== "owner") {
      throw new Error("Unauthorized: Project owner access required");
    }

    await ctx.db.delete(args.relationshipId);

    return { success: true };
  },
});

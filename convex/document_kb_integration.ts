/**
 * Document-to-Knowledge-Graph Integration
 *
 * Provides functionality to extract entities from processed document text chunks
 * and populate the Knowledge Graph with proper provenance tracking.
 *
 * Integration approach:
 * - After document processing completes, scheduler calls extractEntitiesFromDocumentInternal
 * - Entity extraction uses pattern-based methods (no external API calls from Convex)
 * - Entities are created with DOCUMENTED provenance
 * - Relationships link entities to the source document
 */

import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { authComponent } from "./auth";

type DocumentTextChunk = {
  documentId: string;
  documentVersion: number;
  processingAttempt: number;
  chunkIndex: number;
  text: string;
  extractionMethod: string;
  extractedAt: number;
};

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
  return user;
}

/**
 * Validate and clean extracted entity value.
 * Rejects empty, malformed, or ambiguous matches.
 */
function validateEntity(value: string, type: "location" | "stakeholder" | "infrastructure_type" | "date"): { valid: boolean; cleaned?: string } {
  if (!value || typeof value !== "string") return { valid: false };

  const trimmed = value.trim();
  if (trimmed.length === 0) return { valid: false };

  // Accept 4-digit years specifically for date type
  if (type === "date" && /^\d{4}$/.test(trimmed)) {
    return { valid: true, cleaned: trimmed };
  }

  // Reject standalone numbers (ambiguous) - except for validated years above
  if (/^\d+$/.test(trimmed)) return { valid: false };

  // Reject numeric-only or highly fragmented content
  if (trimmed.length < 2) return { valid: false };

  return { valid: true, cleaned: trimmed };
}

/**
 * Extract entities from text using pattern-based extraction.
 * Tracks which chunk each entity was found in for source passage preservation.
 * This runs in Convex without external API calls.
 * Exported for testing.
 */
export function extractEntitiesFromText(text: string): {
  locations: Array<{ name: string; passageIndex?: number; passage?: string }>;
  stakeholders: Array<{ name: string; passageIndex?: number; passage?: string }>;
  infrastructureTypes: Array<{ type: string; passageIndex?: number; passage?: string }>;
  dates: Array<{ value: string; passageIndex?: number; passage?: string }>;
} {
  const locations: Array<{ name: string; passageIndex?: number; passage?: string }> = [];
  const stakeholders: Array<{ name: string; passageIndex?: number; passage?: string }> = [];
  const infrastructureTypes: Array<{ type: string; passageIndex?: number; passage?: string }> = [];
  const dates: Array<{ value: string; passageIndex?: number; passage?: string }> = [];

  // Location patterns - place names and geographic references
  const locationPatterns: [string, RegExp][] = [
    ["city", /\b(Bengaluru|Bangalore|Mysore|Hubli|Belagavi|Kolkata|Delhi|Mumbai|Hyderabad|Chennai|Ahmedabad)\b/gi],
    ["ward_zone", /\b(Ward\s*\d+|Zone\s*\d+|Sector\s*\d+)\b/gi],
    ["preposition", /\b(?:in|at|near|between)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/gi],
  ];

  for (const [, pattern] of locationPatterns) {
    const matches = text.match(pattern);
    if (matches) {
      for (const match of matches) {
        const cleaned = match.replace(/^(in|at|near|between)\s+/i, "");
        const validation = validateEntity(cleaned, "location");
        if (validation.valid && validation.cleaned) {
          locations.push({
            name: validation.cleaned,
            passageIndex: 0,
            passage: text,
          });
        }
      }
    }
  }

  // Infrastructure type patterns
  const infraTypePatterns: Record<string, RegExp> = {
    power_transmission: /\b(transmission|substation|transformer|grid|electrif|power|line|tower|substation)\b/gi,
    road_highway: /\b(road|highway|street|avenue|drive|boulevard|NH-?\d+|national\s+highway|road\s+construction)\b/gi,
    water_supply: /\b(water|pipeline|sewerage|drainage|irrigation|well|reservoir|water\s+treatment)\b/gi,
    railway: /\b(railway|rail|metro|station|track|railway\s+station)\b/gi,
    healthcare: /\b(hospital|clinic|sanitarium|health|medical|hospital\s+building)\b/gi,
    airport: /\b(airport|atf|aerodrome|runway)\b/gi,
    water_quality: /\b(water\s+quality|drainage|storm\s+water|flood|waterlogging)\b/gi,
    air_quality: /\b(air\s+quality|pollution|emission|smog|dust)\b/gi,
    waste: /\b(waste|garbage|landfill|dump|recycling|solid\s+waste)\b/gi,
  };

  for (const [type, pattern] of Object.entries(infraTypePatterns)) {
    const matches = text.match(pattern);
    if (matches) {
      const validation = validateEntity(type, "infrastructure_type");
      if (validation.valid) {
        infrastructureTypes.push({
          type,
          passageIndex: 0,
          passage: text,
        });
      }
    }
  }

  // Date patterns
  const datePatterns = [
    /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/gi,
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s*\d{4}\b/gi,
    /\b(20\d{2})\b/g,
  ];

  for (const pattern of datePatterns) {
    const matches = text.match(pattern);
    if (matches) {
      for (const match of matches) {
        const validation = validateEntity(match, "date");
        if (validation.valid && validation.cleaned) {
          dates.push({
            value: validation.cleaned,
            passageIndex: 0,
            passage: text,
          });
        }
      }
    }
  }

  // Stakeholder patterns (organizations, community groups, authorities)
  const stakeholderPatterns = [
    /\b(Residents|Citizens|Community|Municipality|Municipal|City|Corporation)\b/gi,
    /\b(Authority|Department|Agency|Board|Commission|Division)\b/gi,
    /\b(Contractor|Consultant|Engineer|Supervisor|Planner)\b/gi,
    /\b(Local\s+Body|Gram\s+Panchayat|Ward\s+Council)\b/gi,
  ];

  for (const pattern of stakeholderPatterns) {
    const matches = text.match(pattern);
    if (matches) {
      for (const match of matches) {
        const validation = validateEntity(match, "stakeholder");
        if (validation.valid && validation.cleaned) {
          stakeholders.push({
            name: validation.cleaned,
            passageIndex: 0,
            passage: text,
          });
        }
      }
    }
  }

  // Deduplicate while preserving first occurrence
  const seenLocations = new Set<string>();
  const seenStakeholders = new Set<string>();
  const seenInfraTypes = new Set<string>();
  const seenDates = new Set<string>();

  const result = {
    locations: locations.filter(l => {
      if (seenLocations.has(l.name.toLowerCase())) return false;
      seenLocations.add(l.name.toLowerCase());
      return true;
    }),
    stakeholders: stakeholders.filter(s => {
      if (seenStakeholders.has(s.name.toLowerCase())) return false;
      seenStakeholders.add(s.name.toLowerCase());
      return true;
    }),
    infrastructureTypes: infrastructureTypes.filter(i => {
      if (seenInfraTypes.has(i.type)) return false;
      seenInfraTypes.add(i.type);
      return true;
    }),
    dates: dates.filter(d => {
      if (seenDates.has(d.value.toLowerCase())) return false;
      seenDates.add(d.value.toLowerCase());
      return true;
    }),
  };

  return result;
}

/**
 * Extract entities from chunks and track which chunk each entity was found in.
 * Returns entities with their source passage indices for provenance tracking.
 */
function extractEntitiesWithPassage(
  chunks: DocumentTextChunk[],
): {
  locations: Array<{ name: string; passageIndex: number; passage: string }>;
  stakeholders: Array<{ name: string; passageIndex: number; passage: string }>;
  infrastructureTypes: Array<{ type: string; passageIndex: number; passage: string }>;
  dates: Array<{ value: string; passageIndex: number; passage: string }>;
} {
  const result = {
    locations: [] as Array<{ name: string; passageIndex: number; passage: string }>,
    stakeholders: [] as Array<{ name: string; passageIndex: number; passage: string }>,
    infrastructureTypes: [] as Array<{ type: string; passageIndex: number; passage: string }>,
    dates: [] as Array<{ value: string; passageIndex: number; passage: string }>,
  };

  // Track which passage each entity was found in (first occurrence wins)
  const seenLocations = new Map<string, { passageIndex: number; passage: string }>();
  const seenStakeholders = new Map<string, { passageIndex: number; passage: string }>();
  const seenInfraTypes = new Map<string, { passageIndex: number; passage: string }>();
  const seenDates = new Map<string, { passageIndex: number; passage: string }>();

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const chunkText = chunk.text;

    // Location patterns - place names and geographic references
    const locationPatterns = [
      /\b(Bengaluru|Bangalore|Mysore|Hubli|Belagavi|Kolkata|Delhi|Mumbai|Hyderabad|Chennai|Ahmedabad)\b/gi,
      /\b(Ward\s*\d+|Zone\s*\d+|Sector\s*\d+)\b/gi,
      /\b(?:in|at|near|between)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/gi,
    ];

    for (const pattern of locationPatterns) {
      let match;
      while ((match = pattern.exec(chunkText)) !== null) {
        const name = match[0].replace(/^(in|at|near|between)\s+/i, "");
        const validation = validateEntity(name, "location");
        if (validation.valid && validation.cleaned) {
          const key = validation.cleaned.toLowerCase();
          if (!seenLocations.has(key)) {
            seenLocations.set(key, { passageIndex: i, passage: chunkText.trim() });
          }
        }
      }
    }

    // Stakeholder patterns
    const stakeholderPatterns = [
      /\b(Residents|Citizens|Community|Municipality|Municipal|City|Corporation)\b/gi,
      /\b(Authority|Department|Agency|Board|Commission|Division)\b/gi,
      /\b(Contractor|Consultant|Engineer|Supervisor|Planner)\b/gi,
      /\b(Local\s+Body|Gram\s+Panchayat|Ward\s+Council)\b/gi,
    ];

    for (const pattern of stakeholderPatterns) {
      let match;
      while ((match = pattern.exec(chunkText)) !== null) {
        const validation = validateEntity(match[0], "stakeholder");
        if (validation.valid && validation.cleaned) {
          const key = validation.cleaned.toLowerCase();
          if (!seenStakeholders.has(key)) {
            seenStakeholders.set(key, { passageIndex: i, passage: chunkText.trim() });
          }
        }
      }
    }

    // Infrastructure type patterns
    const infraTypePatterns: Record<string, RegExp> = {
      power_transmission: /\b(transmission|substation|transformer|grid|electrif|power|line|tower|substation)\b/gi,
      road_highway: /\b(road|highway|street|avenue|drive|boulevard|NH-?\d+|national\s+highway|road\s+construction)\b/gi,
      water_supply: /\b(water|pipeline|sewerage|drainage|irrigation|well|reservoir|water\s+treatment)\b/gi,
      railway: /\b(railway|rail|metro|station|track|railway\s+station)\b/gi,
      healthcare: /\b(hospital|clinic|sanitarium|health|medical|hospital\s+building)\b/gi,
      airport: /\b(airport|atf|aerodrome|runway)\b/gi,
      water_quality: /\b(water\s+quality|drainage|storm\s+water|flood|waterlogging)\b/gi,
      air_quality: /\b(air\s+quality|pollution|emission|smog|dust)\b/gi,
      waste: /\b(waste|garbage|landfill|dump|recycling|solid\s+waste)\b/gi,
    };

    for (const [type, pattern] of Object.entries(infraTypePatterns)) {
      if (pattern.test(chunkText)) {
        if (!seenInfraTypes.has(type)) {
          seenInfraTypes.set(type, { passageIndex: i, passage: chunkText.trim() });
        }
      }
    }

    // Date patterns
    const datePatterns = [
      /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/gi,
      /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s*\d{4}\b/gi,
      /\b(20\d{2})\b/g,
    ];

    for (const pattern of datePatterns) {
      let match;
      while ((match = pattern.exec(chunkText)) !== null) {
        const validation = validateEntity(match[0], "date");
        if (validation.valid && validation.cleaned) {
          const key = validation.cleaned.toLowerCase();
          if (!seenDates.has(key)) {
            seenDates.set(key, { passageIndex: i, passage: chunkText.trim() });
          }
        }
      }
    }
  }

  // Convert maps to arrays
  result.locations = Array.from(seenLocations.entries()).map(([name, data]) => ({
    name,
    passageIndex: data.passageIndex,
    passage: data.passage,
  }));
  result.stakeholders = Array.from(seenStakeholders.entries()).map(([name, data]) => ({
    name,
    passageIndex: data.passageIndex,
    passage: data.passage,
  }));
  result.infrastructureTypes = Array.from(seenInfraTypes.entries()).map(([type, data]) => ({
    type,
    passageIndex: data.passageIndex,
    passage: data.passage,
  }));
  result.dates = Array.from(seenDates.entries()).map(([value, data]) => ({
    value,
    passageIndex: data.passageIndex,
    passage: data.passage,
  }));

  return result;
}

/**
 * Internal mutation to be called by document processing scheduler.
 * Extracts entities from stored document text chunks and populates the Knowledge Graph.
 */
async function extractEntitiesImpl(
  ctx: any,
  args: { documentId: string; processingAttempt?: number },
): Promise<{
  success: boolean;
  documentId: string;
  entitiesCreated: number;
  relationshipsCreated: number;
  extractionStatus: "completed" | "failed";
  error?: string;
  extractedEntities: {
    locations: string[];
    stakeholders: string[];
    infrastructureTypes: string[];
    dates: string[];
  };
}> {
  // Get document
  const document = await ctx.db
    .query("documents")
    .filter((q: any) => q.eq(q.field("_id"), args.documentId))
    .first();

  if (!document) throw new Error("Document not found");

  if (document.processingStatus !== "processing") {
    throw new Error("Document must be processing for entity extraction");
  }

  if (
    args.processingAttempt !== undefined &&
    document.processingAttempt !== args.processingAttempt
  ) {
    return {
      success: false,
      documentId: args.documentId,
      entitiesCreated: 0,
      relationshipsCreated: 0,
      extractionStatus: "failed",
      error: "Stale processing attempt",
      extractedEntities: {
        locations: [],
        stakeholders: [],
        infrastructureTypes: [],
        dates: [],
      },
    };
  }

  // Get text chunks with proper indexing
  const chunks = await ctx.db
    .query("document_texts")
    .withIndex("by_document_version", (q: any) =>
      q
        .eq("documentId", args.documentId)
        .eq("documentVersion", document.version)
        .eq("processingAttempt", document.processingAttempt),
    )
    .order("asc", (q: any) => q.field("chunkIndex"))
    .collect();

  if (chunks.length === 0) {
    await ctx.db.patch(args.documentId, {
      processingStatus: "failed",
      processingError: "No extracted text is available for evidence generation",
      processingLeaseExpiresAt: undefined,
      entityExtractionStatus: "failed",
      updatedAt: Date.now(),
    });
    return {
      success: false,
      documentId: args.documentId,
      entitiesCreated: 0,
      relationshipsCreated: 0,
      extractionStatus: "failed",
      error: "No extracted text is available for evidence generation",
      extractedEntities: {
        locations: [],
        stakeholders: [],
        infrastructureTypes: [],
        dates: [],
      },
    };
  }

  const now = Date.now();
  let entitiesCreated = 0;
  let relationshipsCreated = 0;

  try {
    // Mark extraction as in progress
    await ctx.db.patch(args.documentId, {
      entityExtractionStatus: "processing",
      updatedAt: now,
    });

    // Extract entities with passage tracking
    const extractedEntities = extractEntitiesWithPassage(chunks);

    // Simulate user for entity creation
    const systemUser: AppUser = {
      authId: "system:document-entity-extraction",
      name: "System",
      email: "system@risk-automation",
      role: "analyst",
      verificationStatus: "verified",
      isBlocked: false,
      registrationCompleted: true,
      createdAt: Date.now(),
    };

    // Helper to create or get entity and return its ID
    async function getOrCreateEntity(
      entityType: "stakeholder" | "location" | "infrastructure_type",
      name: string,
    ): Promise<{ entityId: string; created: boolean }> {
      // Check for existing entity with same name
      const existing = await ctx.db
        .query("graph_entities")
        .withIndex("by_project", (q: any) => q.eq("projectId", document.projectId))
        .filter((q: any) => q.eq(q.field("entityType"), entityType))
        .collect();

      const existingMatch = existing.find((e: any) =>
        e.name.toLowerCase() === name.toLowerCase(),
      );

      if (existingMatch) {
        return { entityId: existingMatch._id, created: false };
      }

      // Create new entity
      const entityId = await ctx.db.insert("graph_entities", {
        projectId: document.projectId,
        entityType: entityType,
        name: name,
        description: undefined,
        createdAt: now,
        createdBy: systemUser.authId,
        sourceDocumentId: args.documentId,
      });

      return { entityId, created: true };
    }

    async function createRelationshipIfMissing(
      sourceType: "entity" | "project",
      sourceId: string,
      targetType: "entity" | "project",
      targetId: string,
      relationshipType: "LOCATED_IN" | "AFFECTS" | "RELATED_TO",
      passage: string,
    ) {
      const existing = await ctx.db
        .query("graph_relationships")
        .withIndex("by_evidence", (q: any) =>
          q.eq("evidenceRef", args.documentId),
        )
        .filter((q: any) =>
          q.and(
            q.eq(q.field("sourceId"), sourceId),
            q.eq(q.field("targetId"), targetId),
            q.eq(q.field("relationshipType"), relationshipType),
          ),
        )
        .first();
      if (existing) return false;

      await ctx.db.insert("graph_relationships", {
        projectId: document.projectId,
        sourceType,
        sourceId,
        targetType,
        targetId,
        relationshipType,
        evidenceRef: args.documentId,
        sourcePassage: passage,
        evidenceType: "inferred_relationship",
        confidence: 0.5,
        createdBy: systemUser.authId,
        createdAt: now,
      });
      return true;
    }

    // Process locations with source passage preservation
    if (extractedEntities.locations.length > 0) {
      for (const loc of extractedEntities.locations) {
        const entity = await getOrCreateEntity("location", loc.name);
        if (entity.created) entitiesCreated++;
        if (
          await createRelationshipIfMissing(
            "project",
            document.projectId,
            "entity",
            entity.entityId,
            "LOCATED_IN",
            loc.passage,
          )
        ) {
          relationshipsCreated++;
        }
      }
    }

    // Process stakeholders with source passage preservation
    if (extractedEntities.stakeholders.length > 0) {
      for (const stake of extractedEntities.stakeholders) {
        const entity = await getOrCreateEntity("stakeholder", stake.name);
        if (entity.created) entitiesCreated++;
        if (
          await createRelationshipIfMissing(
            "project",
            document.projectId,
            "entity",
            entity.entityId,
            "AFFECTS",
            stake.passage,
          )
        ) {
          relationshipsCreated++;
        }
      }
    }

    // Process infrastructure types with source passage preservation
    if (extractedEntities.infrastructureTypes.length > 0) {
      for (const infra of extractedEntities.infrastructureTypes) {
        const entity = await getOrCreateEntity(
          "infrastructure_type",
          infra.type,
        );
        if (entity.created) entitiesCreated++;
        if (
          await createRelationshipIfMissing(
            "project",
            document.projectId,
            "entity",
            entity.entityId,
            "RELATED_TO",
            infra.passage,
          )
        ) {
          relationshipsCreated++;
        }
      }
    }

    // Mark extraction as completed
    await ctx.db.patch(args.documentId, {
      processingStatus: "completed",
      processingError: undefined,
      processingLeaseExpiresAt: undefined,
      entityExtractionStatus: "completed",
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(
      0,
      internal.riskInternal.generateRiskCandidatesInternalMutation,
      {
        projectId: document.projectId,
        maxCandidates: 10,
        userAuthId: "system:document-risk-automation",
      },
    );

    return {
      success: true,
      documentId: args.documentId,
      entitiesCreated,
      relationshipsCreated,
      extractionStatus: "completed",
      extractedEntities: {
        locations: extractedEntities.locations.map(l => l.name),
        stakeholders: extractedEntities.stakeholders.map(s => s.name),
        infrastructureTypes: extractedEntities.infrastructureTypes.map(i => i.type),
        dates: extractedEntities.dates.map(d => d.value),
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Entity extraction failed";
    await ctx.db.patch(args.documentId, {
      processingStatus: "failed",
      processingError: message.slice(0, 1000),
      processingLeaseExpiresAt: undefined,
      entityExtractionStatus: "failed",
      updatedAt: Date.now(),
    });

    return {
      success: false,
      documentId: args.documentId,
      entitiesCreated,
      relationshipsCreated,
      extractionStatus: "failed",
      error: message,
      extractedEntities: {
        locations: [],
        stakeholders: [],
        infrastructureTypes: [],
        dates: [],
      },
    };
  }
}

export const extractEntitiesFromDocumentInternal = internalMutation({
  args: {
    documentId: v.id("documents"),
    processingAttempt: v.optional(v.number()),
  },
  handler: extractEntitiesImpl,
});

/**
 * Query to get extraction status for a document
 */
export const getDocumentExtractionStatus = query({
  args: { documentId: v.id("documents") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const document = await ctx.db
      .query("documents")
      .filter((q: any) => q.eq(q.field("_id"), args.documentId))
      .first();

    if (!document) throw new Error("Document not found");

    const db = (ctx as any).db;
    const project = await db.get(document.projectId);
    if (!project) throw new Error("Project not found");
    if (currentUser.role === "citizen") {
      throw new Error("Unauthorized: Project access required");
    }
    const canAccess =
      currentUser.role === "admin" ||
      project.ownerId === currentUser.authId ||
      (await db
        .query("project_members")
        .withIndex("project_user", (q: any) =>
          q
            .eq("projectId", document.projectId)
            .eq("userId", currentUser.authId),
        )
        .first()) !== null;
    if (!canAccess) {
      throw new Error("Unauthorized: Project access required");
    }

    // Get entities linked to this document
    const relationships = await ctx.db
      .query("graph_relationships")
      .withIndex("by_evidence", (q: any) => q.eq("evidenceRef", args.documentId as any))
      .collect();

    // Get unique entity IDs
    const entityIds = new Set<string>();
    const sourcePassages: string[] = [];
    for (const rel of relationships) {
      if (rel.sourceType === "entity") {
        entityIds.add(rel.sourceId);
        if (rel.sourcePassage) sourcePassages.push(rel.sourcePassage);
      }
      if (rel.targetType === "entity") {
        entityIds.add(rel.targetId);
        if (rel.targetType === "entity" && (rel as any).sourcePassage) {
          // passage was on source
        }
      }
    }

    const entityDetails = await Promise.all(
      Array.from(entityIds).map(async (id) => {
        const entity = await ctx.db.get(id);
        return entity;
      }),
    );

    return {
      documentId: args.documentId,
      fileName: document.fileName,
      projectId: document.projectId,
      documentType: document.documentType,
      processingStatus: document.processingStatus,
      entityExtractionStatus: document.entityExtractionStatus || "pending",
      storedChunkCount: await (async () => {
        const chunks = await db
          .query("document_texts")
          .withIndex("by_document_version", (q: any) =>
            q
              .eq("documentId", args.documentId)
              .eq("documentVersion", document.version)
              .eq("processingAttempt", document.processingAttempt),
          )
          .collect();
        return chunks.length;
      })(),
      totalChunks: document.totalChunks ?? 0,
      evidenceStatus:
        document.entityExtractionStatus === "completed"
          ? "generated"
          : document.entityExtractionStatus === "failed"
            ? "failed"
            : "pending",
      lastProcessingAttempt: document.processingAttempt,
      failureReason:
        document.processingStatus === "failed"
          ? document.processingError?.slice(0, 1000)
          : undefined,
      retryEligible:
        document.processingStatus === "failed" &&
        (currentUser.role === "admin" ||
          currentUser.role === "project_manager" ||
          currentUser.role === "department_admin"),
      linkedEntities: entityDetails.filter(Boolean),
      relationships: relationships,
      relationshipCount: relationships.length,
      entityCount: entityDetails.filter(Boolean).length,
      sourcePassagesCaptured: sourcePassages.length > 0,
    };
  },
});
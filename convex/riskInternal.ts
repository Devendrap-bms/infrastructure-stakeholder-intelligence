import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { authComponent } from "./auth";
import { requireEvidenceReference } from "./evidenceReferences";
import { internal } from "./_generated/api";
import { computeHistoricalMatchScore, MATCH_THRESHOLDS } from "./risk";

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

type Likelihood = 1 | 2 | 3 | 4 | 5;
type Impact = 1 | 2 | 3 | 4 | 5;
type Exposure = 1 | 2 | 3 | 4 | 5;
type RiskLevel = "low" | "medium" | "high" | "critical" | "INSUFFICIENT_DATA";

const LIKELIHOOD_LABELS: Record<Likelihood, string> = {
  1: "Rare",
  2: "Unlikely",
  3: "Possible",
  4: "Likely",
  5: "Almost Certain",
};

const IMPACT_LABELS: Record<Impact, string> = {
  1: "Negligible",
  2: "Minor",
  3: "Moderate",
  4: "Major",
  5: "Catastrophic",
};

const EXPOSURE_LABELS: Record<Exposure, string> = {
  1: "Minimal Stakeholders Affected",
  2: "Limited Stakeholder Group",
  3: "Multiple Stakeholders Affected",
  4: "Community Wide Impact",
  5: "Societal/Widescale Impact",
};

const RISK_LEVEL_LABELS: Record<RiskLevel, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
  INSUFFICIENT_DATA: "Insufficient Data",
};

const _RISK_LEVEL_THRESHOLDS = {
  low: { max: 20 },
  medium: { min: 21, max: 60 },
  high: { min: 61, max: 80 },
  critical: { min: 81 },
} as const;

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

export async function checkUserAuthorized(ctx: unknown): Promise<AppUser> {
  const user = await getCurrentAppUser(ctx);
  if (!user) throw new Error("Not authenticated");
  if (user.isBlocked) throw new Error("Account is blocked");
  if (!user.registrationCompleted) throw new Error("Account not registered");
  return user;
}

export async function checkUserProjectRole(
  ctx: unknown,
  projectId: string,
  currentUser: AppUser,
): Promise<"owner" | "editor" | "viewer" | "none"> {
  const db = (ctx as any).db;

  const project = await db.get(projectId);
  if (!project) throw new Error("Project not found");

  if (project.ownerId === currentUser.authId) return "owner";
  if (currentUser.role === "admin") return "none";

  const membership = (await db
    .query("project_members")
    .withIndex("project_user", (q: any) =>
      q.eq("projectId", projectId).eq("userId", currentUser.authId),
    )
    .first()) as { role: "owner" | "editor" | "viewer" } | null;

  if (!membership) return "none";
  return membership.role;
}

function _isViewer(
  accessLevel: "owner" | "editor" | "viewer" | "none",
): boolean {
  return accessLevel === "viewer";
}

function _canMutate(
  accessLevel: "owner" | "editor" | "viewer" | "none",
): boolean {
  return accessLevel === "owner" || accessLevel === "editor";
}

export function computeInherentRiskScore(
  likelihood: Likelihood,
  impact: Impact,
  exposure: Exposure,
): number {
  return likelihood * impact * exposure;
}

export function getRiskLevelFromScore(score: number): RiskLevel {
  if (score >= 81) return "critical";
  if (score >= 61) return "high";
  if (score >= 21) return "medium";
  return "low";
}

function _parseScaleValue(value: number | undefined): number {
  if (value === undefined) throw new Error("Scale value cannot be undefined");
  if (value < 1 || value > 5)
    throw new Error("Scale value must be between 1 and 5");
  return value;
}

interface RiskCreationInput {
  projectId: Id<"projects">;
  title: string;
  description: string;
  category: "environmental" | "social" | "technical" | "financial" | "legal";
  entityId?: Id<"graph_entities">;
  stakeholderId?: Id<"graph_entities">;
  locationId?: Id<"graph_entities">;
  likelihood?: Likelihood;
  impact?: Impact;
  exposure?: Exposure;
  evidenceRef: Id<"documents"> | Id<"citizen_feedback"> | Id<"historical_evidence">;
  evidenceType: "verified_fact" | "reported_concern" | "inferred_relationship" | "unverified_hypothesis";
  sourcePassage?: string;
  performedBy: string;
  now: number;
}

interface RiskCreationResult {
  riskId: Id<"risks">;
  riskLevel: RiskLevel;
  inherentRiskScore: number | null;
}

interface EvidenceCreationInput {
  riskId: Id<"risks">;
  evidenceRef: Id<"documents"> | Id<"citizen_feedback"> | Id<"historical_evidence">;
  evidenceType: "DOCUMENTED" | "CITIZEN_VOICE" | "PATTERN_INFERRED" | "HISTORICAL_ANALOG";
  sourceEvidenceType: "verified_fact" | "reported_concern" | "inferred_relationship" | "unverified_hypothesis";
  relevance: "primary" | "supporting";
  evidenceStrength: "verified" | "unverified";
  verificationStatus: "verified" | "unverified";
  sourcePassage?: string;
  addedBy: string;
  addedAt: number;
}

export async function validateGraphEntities(
  ctx: any,
  projectId: Id<"projects">,
  entityId?: Id<"graph_entities">,
  stakeholderId?: Id<"graph_entities">,
  locationId?: Id<"graph_entities">,
): Promise<void> {
  if (entityId) {
    const entity = await ctx.db.get("graph_entities", entityId);
    if (!entity) throw new Error("Entity not found");
    if (entity.projectId !== projectId) throw new Error("Entity does not belong to this project");
  }

  if (stakeholderId) {
    const entity = await ctx.db.get("graph_entities", stakeholderId);
    if (!entity) throw new Error("Stakeholder entity not found");
    if (entity.projectId !== projectId) throw new Error("Stakeholder entity does not belong to this project");
    if (entity.entityType !== "stakeholder") {
      throw new Error("Entity ID must reference a stakeholder entity for stakeholderId");
    }
  }

  if (locationId) {
    const entity = await ctx.db.get("graph_entities", locationId);
    if (!entity) throw new Error("Location entity not found");
    if (entity.projectId !== projectId) throw new Error("Location entity does not belong to this project");
    if (entity.entityType !== "location") {
      throw new Error("Entity ID must reference a location entity for locationId");
    }
  }
}

async function validateAndGetEvidenceRecord(
  ctx: any,
  projectId: Id<"projects">,
  evidenceRef:
    | Id<"documents">
    | Id<"citizen_feedback">
    | Id<"historical_evidence">,
  evidenceType:
    | "verified_fact"
    | "reported_concern"
    | "inferred_relationship"
    | "unverified_hypothesis",
): Promise<{
  evidenceRecord: any;
  evidenceSourceType: "documents" | "citizen_feedback" | "historical_evidence";
}> {
  const reference = requireEvidenceReference(ctx.db, evidenceRef.toString());
  let evidenceRecord: any;
  const evidenceSourceType = reference.table;

  if (reference.table === "documents") {
    evidenceRecord = await ctx.db.get("documents", reference.id);
    if (!evidenceRecord) throw new Error("Document evidence not found");
    if (evidenceRecord.projectId !== projectId) {
      throw new Error("Document evidence must belong to the same project");
    }
    if (
      evidenceType !== "verified_fact" &&
      evidenceType !== "reported_concern"
    ) {
      throw new Error(
        "Document evidence must have evidenceType 'verified_fact' or 'reported_concern'",
      );
    }
  } else if (reference.table === "citizen_feedback") {
    evidenceRecord = await ctx.db.get("citizen_feedback", reference.id);
    if (!evidenceRecord) throw new Error("Citizen feedback evidence not found");
    if (evidenceRecord.projectId !== projectId) {
      throw new Error(
        "Citizen feedback evidence must belong to the same project",
      );
    }
    if (evidenceType !== "reported_concern") {
      throw new Error(
        "Citizen feedback evidence must have evidenceType 'reported_concern'",
      );
    }
  } else {
    evidenceRecord = await ctx.db.get("historical_evidence", reference.id);
    if (!evidenceRecord) throw new Error("Historical evidence not found");
    if (
      evidenceType === "verified_fact" ||
      evidenceType === "reported_concern"
    ) {
      throw new Error(
        "Historical evidence cannot establish a verified current-project risk. Use PATTERN_INFERRED or HISTORICAL_ANALOG for historical evidence.",
      );
    }
  }

  return { evidenceRecord, evidenceSourceType };
}

/**
 * Transparent, evidence-based risk assessment helper (Task 2 Workstream D & F).
 *
 * Separates evidence aggregation from risk assessment:
 * - Never invents scores when evidence is insufficient (< 2 independent items
 *   and no verified evidence -> returns INSUFFICIENT_DATA).
 * - Never treats citizen feedback count alone as severity/impact.
 * - Likelihood reflects historical frequency/overrun patterns and documented signals.
 * - Impact reflects risk category and documented/historical severity indicators.
 * - Exposure reflects distinct affected locations and stakeholder groups.
 */
export function computeEvidenceBasedRiskAssessment(params: {
  category: "environmental" | "social" | "technical" | "financial" | "legal";
  evidenceItems: Array<{
    evidenceType: "DOCUMENTED" | "CITIZEN_VOICE" | "PATTERN_INFERRED" | "HISTORICAL_ANALOG";
    verificationStatus: "verified" | "unverified";
    sourcePassage?: string;
  }>;
  distinctLocations?: number;
  distinctStakeholders?: number;
  historicalMatchScores?: number[];
}): {
  likelihood?: Likelihood;
  impact?: Impact;
  exposure?: Exposure;
  inherentRiskScore: number | null;
  riskLevel: RiskLevel;
  rationale: string;
} {
  const { category, evidenceItems, distinctLocations = 0, distinctStakeholders = 0, historicalMatchScores = [] } = params;
  const documented = evidenceItems.filter((e) => e.evidenceType === "DOCUMENTED");
  const citizen = evidenceItems.filter((e) => e.evidenceType === "CITIZEN_VOICE");
  const historical = evidenceItems.filter((e) => e.evidenceType === "HISTORICAL_ANALOG");
  const verified = evidenceItems.filter((e) => e.verificationStatus === "verified");

  const distinctSourceTypes = new Set(evidenceItems.map((e) => e.evidenceType)).size;
  const hasCorroboration = distinctSourceTypes >= 2 || verified.length >= 1 || (documented.length >= 1 && evidenceItems.length >= 2);

  if (!hasCorroboration || evidenceItems.length < 2) {
    return {
      likelihood: undefined,
      impact: undefined,
      exposure: undefined,
      inherentRiskScore: null,
      riskLevel: "INSUFFICIENT_DATA",
      rationale: `Insufficient corroborated evidence (${evidenceItems.length} item(s) across ${distinctSourceTypes} source type(s), ${verified.length} verified). Retaining INSUFFICIENT_DATA.`,
    };
  }

  // Likelihood (1-5): driven by historical frequency/match strength and documented occurrence
  let likelihoodVal = 2;
  if (historical.length >= 2 || historicalMatchScores.some((s) => s >= 0.7)) {
    likelihoodVal += 1;
  }
  if (documented.length >= 1 && (historical.length >= 1 || citizen.length >= 1)) {
    likelihoodVal += 1;
  }
  if (verified.length >= 1 && historical.length >= 2) {
    likelihoodVal += 1;
  }
  const likelihood = Math.max(1, Math.min(5, likelihoodVal)) as Likelihood;

  // Impact (1-5): driven by category severity and documented/historical hazard indicators (not feedback volume)
  const categoryBaseImpact: Record<string, number> = {
    environmental: 3,
    social: 3,
    legal: 3,
    technical: 2,
    financial: 2,
  };
  let impactVal = categoryBaseImpact[category] ?? 2;
  const combinedPassages = evidenceItems.map((e) => (e.sourcePassage || "").toLowerCase()).join(" ");
  if (/(contamination|collapse|displacement|hazardous|critical|overrun|violation|flood)/.test(combinedPassages)) {
    impactVal += 1;
  }
  if (verified.length >= 1 && /(catastrophic|major|severe|eviction|toxic)/.test(combinedPassages)) {
    impactVal += 1;
  }
  const impact = Math.max(1, Math.min(5, impactVal)) as Impact;

  // Exposure (1-5): driven by distinct locations & stakeholder groups affected
  let exposureVal = 1;
  if (distinctLocations >= 1 || distinctStakeholders >= 1) exposureVal = 2;
  if (distinctLocations >= 2 || (distinctLocations >= 1 && distinctStakeholders >= 2)) exposureVal = 3;
  if (distinctLocations >= 4 || distinctStakeholders >= 4) exposureVal = 4;
  const exposure = Math.max(1, Math.min(5, exposureVal)) as Exposure;

  const inherentRiskScore = computeInherentRiskScore(likelihood, impact, exposure);
  const riskLevel = getRiskLevelFromScore(inherentRiskScore);

  return {
    likelihood,
    impact,
    exposure,
    inherentRiskScore,
    riskLevel,
    rationale: `Provisional assessment from ${evidenceItems.length} evidence items (DOCUMENTED=${documented.length}, HISTORICAL_ANALOG=${historical.length}, CITIZEN_VOICE=${citizen.length}, verified=${verified.length}; distinctLocations=${distinctLocations}): L=${likelihood}, I=${impact}, E=${exposure} -> score=${inherentRiskScore} (${riskLevel}).`,
  };
}

function calculateRiskScoreAndLevel(
  likelihood: Likelihood | undefined,
  impact: Impact | undefined,
  exposure: Exposure | undefined,
): { inherentRiskScore: number | null; riskLevel: RiskLevel } {
  if (likelihood === undefined || impact === undefined || exposure === undefined) {
    return { inherentRiskScore: null, riskLevel: "INSUFFICIENT_DATA" };
  }
  const inherentRiskScore = computeInherentRiskScore(likelihood, impact, exposure);
  const riskLevel = getRiskLevelFromScore(inherentRiskScore);
  return { inherentRiskScore, riskLevel };
}

async function deriveEvidenceStrengthAndVerification(
  ctx: any,
  evidenceSourceType: "documents" | "citizen_feedback" | "historical_evidence",
  evidenceRef: Id<"documents"> | Id<"citizen_feedback"> | Id<"historical_evidence">,
): Promise<{ evidenceStrength: "verified" | "unverified"; verificationStatus: "verified" | "unverified" }> {
  if (evidenceSourceType === "documents") {
    const verificationRecord = await ctx.db
      .query("evidence_verifications")
      .withIndex("by_evidence", (q: any) => q.eq("evidenceRef", evidenceRef))
      .first();
    if (verificationRecord) {
      return { evidenceStrength: "verified", verificationStatus: "verified" };
    }
  } else if (evidenceSourceType === "citizen_feedback") {
    const verificationRecord = await ctx.db
      .query("evidence_verifications")
      .withIndex("by_evidence", (q: any) => q.eq("evidenceRef", evidenceRef))
      .first();
    if (verificationRecord) {
      return { evidenceStrength: "verified", verificationStatus: "verified" };
    }
  }
  // Historical evidence is always unverified for current-project facts
  return { evidenceStrength: "unverified", verificationStatus: "unverified" };
}

function deriveSourceEvidenceType(
  evidenceSourceType: "documents" | "citizen_feedback" | "historical_evidence",
): "verified_fact" | "reported_concern" | "unverified_hypothesis" {
  if (evidenceSourceType === "documents") return "verified_fact";
  if (evidenceSourceType === "citizen_feedback") return "reported_concern";
  return "unverified_hypothesis";
}

function deriveEvidenceProvenance(
  evidenceSourceType: "documents" | "citizen_feedback" | "historical_evidence",
): "DOCUMENTED" | "CITIZEN_VOICE" | "HISTORICAL_ANALOG" {
  if (evidenceSourceType === "documents") return "DOCUMENTED";
  if (evidenceSourceType === "citizen_feedback") return "CITIZEN_VOICE";
  return "HISTORICAL_ANALOG";
}

export async function createRiskRecord(
  ctx: any,
  input: RiskCreationInput,
): Promise<RiskCreationResult> {
  await validateGraphEntities(ctx, input.projectId, input.entityId, input.stakeholderId, input.locationId);

  const { evidenceRecord, evidenceSourceType } = await validateAndGetEvidenceRecord(
    ctx,
    input.projectId,
    input.evidenceRef,
    input.evidenceType,
  );

  const { inherentRiskScore, riskLevel } = calculateRiskScoreAndLevel(
    input.likelihood,
    input.impact,
    input.exposure,
  );

  const riskId = await ctx.db.insert("risks", {
    projectId: input.projectId,
    entityId: input.entityId,
    stakeholderId: input.stakeholderId,
    locationId: input.locationId,
    title: input.title,
    description: input.description,
    category: input.category,
    likelihood: input.likelihood,
    impact: input.impact,
    exposure: input.exposure,
    inherentRiskScore,
    residualRiskScore: undefined,
    riskLevel,
    status: "PENDING_REVIEW",
    auditTrail: [
      {
        action: "identified",
        performedBy: input.performedBy,
        performedAt: input.now,
      },
    ],
    createdBy: input.performedBy,
    createdAt: input.now,
    updatedAt: input.now,
  });

  const { evidenceStrength, verificationStatus } = await deriveEvidenceStrengthAndVerification(
    ctx,
    evidenceSourceType,
    input.evidenceRef,
  );

  const derivedSourceEvidenceType = deriveSourceEvidenceType(evidenceSourceType);
  const derivedEvidenceProvenance = deriveEvidenceProvenance(evidenceSourceType);

  await ctx.db.insert("evidence_items", {
    riskId,
    evidenceType: derivedEvidenceProvenance,
    evidenceRef: input.evidenceRef,
    sourceEvidenceType: derivedSourceEvidenceType,
    relevance: "primary",
    evidenceStrength,
    verificationStatus,
    sourcePassage: input.sourcePassage,
    addedBy: input.performedBy,
    addedAt: input.now,
  });

  return { riskId, riskLevel, inherentRiskScore };
}

export async function addEvidenceToRisk(
  ctx: any,
  input: EvidenceCreationInput,
): Promise<{ evidenceItemId: Id<"evidence_items"> }> {
  const evidenceItemId = await ctx.db.insert("evidence_items", {
    riskId: input.riskId,
    evidenceType: input.evidenceType,
    evidenceRef: input.evidenceRef,
    sourceEvidenceType: input.sourceEvidenceType,
    relevance: input.relevance,
    evidenceStrength: input.evidenceStrength,
    verificationStatus: input.verificationStatus,
    sourcePassage: input.sourcePassage,
    addedBy: input.addedBy,
    addedAt: input.addedAt,
  });

  return { evidenceItemId };
}

interface CandidateFactor {
  factorId: string;
  category: "environmental" | "social" | "technical" | "financial" | "legal";
  documentTypes: string[];
  keywords: string[];
  titleTemplate: string;
  descriptionTemplate: string;
  requiresProjectStatus?: string[];
  sourcePassageExtractor: (doc: any, project: any) => string | undefined;
}

const PILOT_FACTORS: CandidateFactor[] = [
  {
    factorId: "E1",
    category: "environmental",
    documentTypes: ["EIA", "ESIA", "EMP"],
    keywords: ["water", "discharge", "effluent", "river", "contamination", "pollution", "water body", "aquatic"],
    titleTemplate: "Water pollution / contamination risk",
    descriptionTemplate: "Project involves activities with potential water discharge or contamination identified in {documentType} document (preliminary keyword match).",
    sourcePassageExtractor: (doc, project) => doc.metadata?.description,
  },
  {
    factorId: "S1",
    category: "social",
    documentTypes: ["SIA", "public_hearing_record"],
    keywords: ["acquisition", "compensation", "displacement", "rehabilitation", "land acquisition", "resettlement"],
    titleTemplate: "Land acquisition disputes risk",
    descriptionTemplate: "Project involves land acquisition with potential compensation or displacement issues identified in {documentType} document (preliminary keyword match).",
    sourcePassageExtractor: (doc, project) => doc.metadata?.description,
  },
  {
    factorId: "T5",
    category: "technical",
    documentTypes: ["DPR", "feasibility_report"],
    keywords: ["geotechnical", "foundation", "soil", "seismic", "subsidence", "bearing capacity", "ground condition"],
    titleTemplate: "Geotechnical / foundation risk",
    descriptionTemplate: "Project involves potential geotechnical or foundation challenges identified in {documentType} document.",
    sourcePassageExtractor: (doc, project) => doc.metadata?.description,
  },
  {
    factorId: "L1",
    category: "legal",
    documentTypes: ["EIA", "ESIA", "EMP"],
    keywords: ["clearance", "compliance", "violation", "environmental clearance", "ec condition", "condition compliance"],
    titleTemplate: "Environmental clearance violations risk",
    descriptionTemplate: "Project has environmental clearance conditions with potential compliance issues identified in {documentType} document (preliminary keyword match).",
    sourcePassageExtractor: (doc, project) => doc.metadata?.description,
  },
  {
    factorId: "F1",
    category: "financial",
    documentTypes: ["DPR"],
    keywords: ["budget", "cost", "overrun", "revised estimate", "expenditure", "cost escalation"],
    titleTemplate: "Cost overrun risk",
    descriptionTemplate: "Project has documented cost estimates with potential for cost overrun identified in DPR document (preliminary keyword match).",
    requiresProjectStatus: ["active", "completed"],
    sourcePassageExtractor: (doc, project) => doc.metadata?.description,
  },
];

function extractMatchingPassage(
  chunkTexts: string[],
  keywords: string[],
  fallback?: string,
): string | undefined {
  for (const chunk of chunkTexts) {
    const sentences = chunk.split(/(?<=[.!?])\s+/);
    for (const sentence of sentences) {
      const lower = sentence.toLowerCase();
      if (keywords.some((kw) => lower.includes(kw.toLowerCase()))) {
        const trimmed = sentence.trim();
        if (trimmed.length > 0) {
          return trimmed.slice(0, 400);
        }
      }
    }
    const lowerChunk = chunk.toLowerCase();
    for (const kw of keywords) {
      const idx = lowerChunk.indexOf(kw.toLowerCase());
      if (idx !== -1) {
        const start = Math.max(0, idx - 120);
        const end = Math.min(chunk.length, idx + 280);
        return chunk.slice(start, end).trim();
      }
    }
  }
  return fallback;
}

function matchesFactor(
  doc: any,
  project: any,
  factor: CandidateFactor,
  chunkTexts: string[] = [],
): boolean {
  if (!factor.documentTypes.includes(doc.documentType)) return false;
  if (factor.requiresProjectStatus && !factor.requiresProjectStatus.includes(project.status)) return false;

  // When extracted document chunks are available, match against actual document content
  // rather than relying solely on document titles or metadata.
  if (chunkTexts.length > 0) {
    const combinedChunkText = chunkTexts.join(" ").toLowerCase();
    return factor.keywords.some((keyword) =>
      combinedChunkText.includes(keyword.toLowerCase()),
    );
  }

  const searchText = `${project.description || ""} ${doc.metadata?.title || ""} ${doc.metadata?.description || ""}`.toLowerCase();
  return factor.keywords.some((keyword) => searchText.includes(keyword.toLowerCase()));
}

/**
 * Build unified deduplication key for risk candidates.
 * Format: ${projectId}:${category}:${factorId}
 * Used by both document-based and feedback-based risk generation.
 */
export function buildUnifiedDedupKey(
  projectId: string,
  category: string,
  factorId: string,
  extra?: string,
): string {
  const baseKey = `${projectId}:${category}:${factorId}`;
  return extra ? `${baseKey}:${extra}` : baseKey;
}

function buildDeduplicationKey(
  projectId: Id<"projects">,
  category: string,
  factorId: string,
): string {
  return buildUnifiedDedupKey(projectId as unknown as string, category, factorId);
}

export async function generateRiskCandidatesInternal(
  ctx: any,
  projectId: Id<"projects">,
  currentUser: AppUser,
  maxCandidates?: number,
): Promise<{
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
  riskIds: Id<"risks">[];
}> {
  const now = Date.now();
  const createdRiskIds: Id<"risks">[] = [];
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const errors: string[] = [];

  const project = await ctx.db.get(projectId);
  if (!project) throw new Error("Project not found");

  const documents = await ctx.db
    .query("documents")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .filter((q: any) => q.eq(q.field("processingStatus"), "completed"))
    .collect();

  if (documents.length === 0) {
    return { created: 0, updated: 0, skipped: 0, errors: [], riskIds: [] };
  }

  const existingRisks = await ctx.db
    .query("risks")
    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
    .collect();

  const dedupMap = new Map<string, Id<"risks">>();
  for (const risk of existingRisks) {
    // Check if this is an auto-generated risk with factorId in audit trail
    let factorId: string | undefined;
    if (risk.auditTrail && risk.auditTrail.length > 0) {
      const firstEntry = risk.auditTrail[0];
      if (firstEntry.performedBy === "system:generateRiskCandidates" && firstEntry.notes) {
        // Extract factorId from notes: "Auto-generated from ... matching factor E1"
        const match = firstEntry.notes.match(/matching factor ([A-Z]\d+)/);
        if (match) factorId = match[1];
      }
    }

    // Build dedup key: use factorId if available (for auto-generated risks),
    // otherwise use entityId (for manually created risks)
    const keyPart = factorId ?? (risk.entityId ? risk.entityId as unknown as string : undefined);
    if (keyPart) {
      const key = buildDeduplicationKey(projectId, risk.category, keyPart);
      dedupMap.set(key, risk._id);
    }
  }

  let candidateCount = 0;

  for (const doc of documents) {
    // Retrieve actual extracted document text chunks for this document
    const textChunks = await ctx.db
      .query("document_texts")
      .withIndex("by_project_document", (q: any) =>
        q.eq("projectId", projectId).eq("documentId", doc._id),
      )
      .collect();
    const chunkTexts: string[] = textChunks
      .sort((a: any, b: any) => a.chunkIndex - b.chunkIndex)
      .map((c: any) => c.text);

    for (const factor of PILOT_FACTORS) {
      if (maxCandidates && candidateCount >= maxCandidates) break;

      if (matchesFactor(doc, project, factor, chunkTexts)) {
        const sourcePassage = extractMatchingPassage(
          chunkTexts,
          factor.keywords,
          factor.sourcePassageExtractor(doc, project),
        );
        const dedupKey = buildDeduplicationKey(projectId, factor.category, factor.factorId);

        if (dedupMap.has(dedupKey)) {
          const existingRiskId = dedupMap.get(dedupKey)!;
          try {
            // Check if evidence already exists for this risk + document to prevent duplicates
            const existingEvidence = await ctx.db
              .query("evidence_items")
              .withIndex("by_risk", (q: any) => q.eq("riskId", existingRiskId))
              .filter((q: any) => q.eq(q.field("evidenceRef"), doc._id))
              .first();

            if (existingEvidence) {
              // Evidence already exists for this document on this risk - skip
              skipped++;
              candidateCount++;
            } else {
              const { evidenceRecord, evidenceSourceType } = await validateAndGetEvidenceRecord(
                ctx,
                projectId,
                doc._id as Id<"documents">,
                "verified_fact",
              );

              const { evidenceStrength, verificationStatus } = await deriveEvidenceStrengthAndVerification(
                ctx,
                evidenceSourceType,
                doc._id as Id<"documents">,
              );

              const derivedSourceEvidenceType = deriveSourceEvidenceType(evidenceSourceType);
              const derivedEvidenceProvenance = deriveEvidenceProvenance(evidenceSourceType);

              await ctx.db.insert("evidence_items", {
                riskId: existingRiskId,
                evidenceType: derivedEvidenceProvenance,
                evidenceRef: doc._id,
                sourceEvidenceType: derivedSourceEvidenceType,
                relevance: "supporting",
                evidenceStrength,
                verificationStatus,
                sourcePassage,
                addedBy: "system:generateRiskCandidates",
                addedAt: now,
              });

            // Also auto-link historical evidence to existing risk if not already linked
            try {
              const allHistorical = await ctx.db
                .query("historical_evidence")
                .collect() as any[];

              for (const historical of allHistorical) {
                const match = computeHistoricalMatchScore(project, historical);
                if (match.matchScore >= MATCH_THRESHOLDS.WEAK) {
                  // Dedup per (risk, historical record): the same historical
                  // record may link to multiple genuinely relevant risks.
                  const projectRelationships = await ctx.db
                    .query("graph_relationships")
                    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
                    .filter((q: any) =>
                      q.eq(q.field("relationshipType"), "RELATED_TO")
                        .eq(q.field("targetType"), "historical_case")
                        .eq(q.field("targetId"), historical._id),
                    )
                    .collect();
                  const existing = projectRelationships.find((rel: any) => {
                    try {
                      return JSON.parse(rel.sourcePassage || "{}").linkedRiskId === existingRiskId;
                    } catch {
                      return false;
                    }
                  });

                  if (!existing) {
                    const rationale = {
                      matchScore: match.matchScore,
                      matchStrength: match.matchStrength,
                      matchingAttributes: match.matchingAttributes,
                      contributingFactors: match.contributingFactors,
                      sourceProject: project.name,
                      historicalRecord: historical.title,
                      autoLinked: true,
                      linkedRiskId: existingRiskId,
                    };

                    await ctx.db.insert("graph_relationships", {
                      projectId,
                      sourceType: "project",
                      sourceId: projectId,
                      targetType: "historical_case",
                      targetId: historical._id,
                      relationshipType: "RELATED_TO",
                      evidenceRef: historical._id,
                      evidenceType: "unverified_hypothesis",
                      sourcePassage: JSON.stringify(rationale),
                      confidence: match.matchScore,
                      createdAt: now,
                      createdBy: "system:historical-auto-link",
                    });
                  }
                }
              }
            } catch (e) {
              errors.push(`Failed to auto-link historical evidence for existing risk ${existingRiskId}: ${(e as Error).message}`);
            }

            createdRiskIds.push(existingRiskId);
            updated++;
            candidateCount++;
            }
          } catch (e) {
            errors.push(`Failed to add supporting evidence to existing risk ${existingRiskId}: ${(e as Error).message}`);
          }
        } else {
          try {
            const { evidenceRecord, evidenceSourceType } = await validateAndGetEvidenceRecord(
              ctx,
              projectId,
              doc._id as Id<"documents">,
              "verified_fact",
            );

            const { evidenceStrength, verificationStatus } = await deriveEvidenceStrengthAndVerification(
              ctx,
              evidenceSourceType,
              doc._id as Id<"documents">,
            );

            const derivedSourceEvidenceType = deriveSourceEvidenceType(evidenceSourceType);
            const derivedEvidenceProvenance = deriveEvidenceProvenance(evidenceSourceType);

            const riskId = await ctx.db.insert("risks", {
              projectId,
              entityId: undefined,
              stakeholderId: undefined,
              locationId: undefined,
              title: factor.titleTemplate,
              description: factor.descriptionTemplate.replace("{documentType}", doc.documentType),
              category: factor.category,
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
                  performedBy: "system:generateRiskCandidates",
                  performedAt: now,
                  notes: `Auto-generated from ${doc.documentType} document (${doc._id}) matching factor ${factor.factorId}`,
                },
              ],
              createdBy: currentUser.authId,
              createdAt: now,
              updatedAt: now,
            });

            await ctx.db.insert("evidence_items", {
              riskId,
              evidenceType: derivedEvidenceProvenance,
              evidenceRef: doc._id,
              sourceEvidenceType: derivedSourceEvidenceType,
              relevance: "primary",
              evidenceStrength,
              verificationStatus,
              sourcePassage,
              addedBy: "system:generateRiskCandidates",
              addedAt: now,
            });

            // Auto-link historical evidence analogues to this newly created risk
            try {
              const allHistorical = await ctx.db
                .query("historical_evidence")
                .collect() as any[];

              for (const historical of allHistorical) {
                const match = computeHistoricalMatchScore(project, historical);
                if (match.matchScore >= MATCH_THRESHOLDS.WEAK) {
                  // Dedup per (risk, historical record): the same historical
                  // record may link to multiple genuinely relevant risks.
                  const projectRelationships = await ctx.db
                    .query("graph_relationships")
                    .withIndex("by_project", (q: any) => q.eq("projectId", projectId))
                    .filter((q: any) =>
                      q.eq(q.field("relationshipType"), "RELATED_TO")
                        .eq(q.field("targetType"), "historical_case")
                        .eq(q.field("targetId"), historical._id),
                    )
                    .collect();
                  const existing = projectRelationships.find((rel: any) => {
                    try {
                      return JSON.parse(rel.sourcePassage || "{}").linkedRiskId === riskId;
                    } catch {
                      return false;
                    }
                  });

                  if (!existing) {
                    const rationale = {
                      matchScore: match.matchScore,
                      matchStrength: match.matchStrength,
                      matchingAttributes: match.matchingAttributes,
                      contributingFactors: match.contributingFactors,
                      sourceProject: project.name,
                      historicalRecord: historical.title,
                      autoLinked: true,
                      linkedRiskId: riskId,
                    };

                    await ctx.db.insert("graph_relationships", {
                      projectId,
                      sourceType: "project",
                      sourceId: projectId,
                      targetType: "historical_case",
                      targetId: historical._id,
                      relationshipType: "RELATED_TO",
                      evidenceRef: historical._id,
                      evidenceType: "unverified_hypothesis",
                      sourcePassage: JSON.stringify(rationale),
                      confidence: match.matchScore,
                      createdAt: now,
                      createdBy: "system:historical-auto-link",
                    });
                  }
                }
              }
            } catch (e) {
              errors.push(`Failed to auto-link historical evidence for risk ${riskId}: ${(e as Error).message}`);
            }

            createdRiskIds.push(riskId);
            created++;
            candidateCount++;
            dedupMap.set(dedupKey, riskId);
          } catch (e) {
            errors.push(`Failed to create risk for factor ${factor.factorId} from document ${doc._id}: ${(e as Error).message}`);
          }
        }
      } else {
        skipped++;
      }
    }
    if (maxCandidates && candidateCount >= maxCandidates) break;
  }

  return { created, updated, skipped, errors, riskIds: createdRiskIds };
}

// Internal mutation to persist FastAPI /document-intelligence structured output
export const applyDocumentIntelligenceResults = internalMutation({
  args: {
    projectId: v.id("projects"),
    documentId: v.id("documents"),
    documentedRisks: v.array(
      v.object({
        title: v.string(),
        category: v.string(),
        concernCategory: v.optional(v.string()),
        urgency: v.optional(v.string()),
        sourcePassage: v.string(),
        chunkIndex: v.number(),
        confidence: v.number(),
      }),
    ),
    mitigationMeasures: v.array(
      v.object({
        measure: v.string(),
        sourcePassage: v.string(),
        chunkIndex: v.number(),
      }),
    ),
  },
  handler: async (ctx: any, args) => {
    const now = Date.now();
    const project = await ctx.db.get(args.projectId);
    if (!project) return { risksCreated: 0, mitigationsCreated: 0 };

    const validCats = new Set(["environmental", "social", "technical", "financial", "legal"]);
    const existingRisks = await ctx.db
      .query("risks")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    let risksCreated = 0;
    let mitigationsCreated = 0;

    for (const dr of args.documentedRisks.slice(0, 10)) {
      const cat = (validCats.has(dr.category) ? dr.category : "technical") as
        | "environmental"
        | "social"
        | "technical"
        | "financial"
        | "legal";
      const normTitle = dr.title.trim().toLowerCase().slice(0, 80);

      const duplicate = existingRisks.find(
        (r: any) =>
          r.category === cat &&
          (r.title.trim().toLowerCase().slice(0, 80) === normTitle ||
            r.description?.toLowerCase().includes(normTitle.slice(0, 40))),
      );

      let riskId: Id<"risks">;
      if (duplicate) {
        riskId = duplicate._id;
        const existingEv = await ctx.db
          .query("evidence_items")
          .withIndex("by_risk", (q: any) => q.eq("riskId", riskId))
          .filter((q: any) => q.eq(q.field("evidenceRef"), args.documentId))
          .first();
        if (!existingEv) {
          await ctx.db.insert("evidence_items", {
            riskId,
            evidenceType: "DOCUMENTED",
            evidenceRef: args.documentId,
            sourceEvidenceType: "verified_fact",
            relevance: "supporting",
            evidenceStrength: "unverified",
            verificationStatus: "unverified",
            sourcePassage: `[Chunk ${dr.chunkIndex}] ${dr.sourcePassage}`,
            addedBy: "system:document-intelligence",
            addedAt: now,
          });
        }
      } else {
        riskId = await ctx.db.insert("risks", {
          projectId: args.projectId,
          title: dr.title.slice(0, 140),
          description: `Extracted by Document Intelligence (chunk ${dr.chunkIndex}${dr.concernCategory ? `, ${dr.concernCategory}` : ""}): ${dr.sourcePassage}`,
          category: cat,
          likelihood: undefined,
          impact: undefined,
          exposure: undefined,
          inherentRiskScore: null,
          riskLevel: "INSUFFICIENT_DATA",
          status: "PENDING_REVIEW",
          auditTrail: [
            {
              action: "identified",
              performedBy: "system:document-intelligence",
              performedAt: now,
              notes: `Extracted from document ${args.documentId} chunk ${dr.chunkIndex} (confidence ${dr.confidence})`,
            },
          ],
          createdBy: "system:document-intelligence",
          createdAt: now,
          updatedAt: now,
        });

        await ctx.db.insert("evidence_items", {
          riskId,
          evidenceType: "DOCUMENTED",
          evidenceRef: args.documentId,
          sourceEvidenceType: "verified_fact",
          relevance: "primary",
          evidenceStrength: "unverified",
          verificationStatus: "unverified",
          sourcePassage: `[Chunk ${dr.chunkIndex}] ${dr.sourcePassage}`,
          addedBy: "system:document-intelligence",
          addedAt: now,
        });

        const riskEntityId = await ctx.db.insert("graph_entities", {
          projectId: args.projectId,
          entityType: "risk_factor",
          name: dr.title.slice(0, 100),
          description: dr.sourcePassage,
          createdAt: now,
          createdBy: "system:document-intelligence",
          sourceDocumentId: args.documentId,
        });
        await ctx.db.insert("graph_relationships", {
          projectId: args.projectId,
          sourceType: "project",
          sourceId: args.projectId,
          targetType: "entity",
          targetId: riskEntityId,
          relationshipType: "HAS_RISK",
          evidenceRef: args.documentId,
          sourcePassage: dr.sourcePassage,
          evidenceType: "inferred_relationship",
          evidenceCategory: "DOCUMENTED",
          confidence: dr.confidence,
          createdBy: "system:document-intelligence",
          createdAt: now,
        });

        existingRisks.push({ _id: riskId, category: cat, title: dr.title, description: dr.sourcePassage });
        risksCreated++;
      }
    }

    for (const mm of args.mitigationMeasures.slice(0, 8)) {
      const mitEntityId = await ctx.db.insert("graph_entities", {
        projectId: args.projectId,
        entityType: "mitigation",
        name: mm.measure.slice(0, 120),
        description: mm.sourcePassage,
        createdAt: now,
        createdBy: "system:document-intelligence",
        sourceDocumentId: args.documentId,
      });
      await ctx.db.insert("graph_relationships", {
        projectId: args.projectId,
        sourceType: "project",
        sourceId: args.projectId,
        targetType: "entity",
        targetId: mitEntityId,
        relationshipType: "MITIGATED_BY",
        evidenceRef: args.documentId,
        sourcePassage: mm.sourcePassage,
        evidenceType: "inferred_relationship",
        evidenceCategory: "DOCUMENTED",
        createdBy: "system:document-intelligence",
        createdAt: now,
      });
      mitigationsCreated++;
    }

    return { risksCreated, mitigationsCreated };
  },
});

// Internal action to call ML service /document-intelligence safely if available
export const callDocumentIntelligenceAction = internalAction({
  args: {
    projectId: v.id("projects"),
    documentId: v.id("documents"),
    documentType: v.string(),
    chunks: v.array(v.string()),
  },
  handler: async (ctx: any, args) => {
    const ML_SERVICE_URL = process.env.ML_SERVICE_URL;
    const ML_SERVICE_API_KEY = process.env.ML_SERVICE_API_KEY;

    if (!ML_SERVICE_URL || !ML_SERVICE_API_KEY || args.chunks.length === 0) {
      return null;
    }

    try {
      const resp = await fetch(`${ML_SERVICE_URL}/document-intelligence`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ML_SERVICE_API_KEY}`,
        },
        body: JSON.stringify({
          chunks: args.chunks.slice(0, 64),
          document_type: args.documentType,
        }),
      });

      if (!resp.ok) {
        console.warn(`ML document-intelligence returned status ${resp.status}`);
        return null;
      }

      const data = await resp.json();
      if (data && (Array.isArray(data.documentedRisks) || Array.isArray(data.mitigationMeasures))) {
        await ctx.runMutation(internal.riskInternal.applyDocumentIntelligenceResults, {
          projectId: args.projectId,
          documentId: args.documentId,
          documentedRisks: (data.documentedRisks || []).map((r: any) => ({
            title: String(r.title || "Documented risk"),
            category: String(r.category || "technical"),
            concernCategory: r.concernCategory ? String(r.concernCategory) : undefined,
            urgency: r.urgency ? String(r.urgency) : undefined,
            sourcePassage: String(r.sourcePassage || ""),
            chunkIndex: Number(r.chunkIndex ?? 0),
            confidence: Number(r.confidence ?? 0.5),
          })),
          mitigationMeasures: (data.mitigationMeasures || []).map((m: any) => ({
            measure: String(m.measure || ""),
            sourcePassage: String(m.sourcePassage || ""),
            chunkIndex: Number(m.chunkIndex ?? 0),
          })),
        });
      }
      return data;
    } catch (e) {
      console.warn("Failed to call ML document-intelligence endpoint:", e);
      return null;
    }
  },
});

// Update initial risk analysis status on project
export const updateInitialRiskAnalysisStatus = internalMutation({
  args: {
    projectId: v.id("projects"),
    status: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("completed"),
      v.literal("partial"),
      v.literal("failed"),
    ),
    error: v.optional(v.string()),
    summary: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    const now = Date.now();
    await ctx.db.patch(args.projectId, {
      initialRiskAnalysisStatus: args.status,
      initialRiskAnalysisError: args.error,
      initialRiskAnalysisUpdatedAt: now,
      initialRiskAnalysisSummary: args.summary,
    });
  },
});

// Link historical evidence to project risks and Knowledge Graph
export const linkHistoricalEvidenceForProject = internalMutation({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx: any, args) => {
    const now = Date.now();
    const project = await ctx.db.get(args.projectId);
    if (!project) return { linked: 0 };

    const allHistorical = await ctx.db.query("historical_evidence").collect();
    const projectRisks = await ctx.db
      .query("risks")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    let linkedCount = 0;

    const scoredMatches = allHistorical
      .map((historical: any) => ({
        historical,
        match: computeHistoricalMatchScore(project, historical),
      }))
      .filter((item: any) => item.match.matchScore >= MATCH_THRESHOLDS.WEAK)
      .sort((a: any, b: any) => b.match.matchScore - a.match.matchScore)
      .slice(0, 10);

    for (const { historical, match } of scoredMatches) {
      // Link to project in graph_relationships
      const existingProjectRel = await ctx.db
        .query("graph_relationships")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .filter((q: any) =>
          q.eq(q.field("relationshipType"), "RELATED_TO")
            .eq(q.field("targetType"), "historical_case")
            .eq(q.field("targetId"), historical._id),
        )
        .first();

      if (!existingProjectRel) {
        const rationale = {
          matchScore: match.matchScore,
          matchStrength: match.matchStrength,
          matchingAttributes: match.matchingAttributes,
          contributingFactors: match.contributingFactors,
          sourceProject: project.name,
          historicalRecord: historical.title,
          autoLinked: true,
        };

        await ctx.db.insert("graph_relationships", {
          projectId: args.projectId,
          sourceType: "project",
          sourceId: args.projectId,
          targetType: "historical_case",
          targetId: historical._id,
          relationshipType: "RELATED_TO",
          evidenceRef: historical._id,
          evidenceType: "unverified_hypothesis",
          sourcePassage: JSON.stringify(rationale),
          confidence: match.matchScore,
          createdAt: now,
          createdBy: "system:historical-auto-link",
        });
        linkedCount++;
      }

      // Also connect category-relevant historical records to each generated project risk (max 3 per risk)
      for (const risk of projectRisks) {
        const hCats = historical.relatedCategories || [];
        if (hCats.length > 0 && !hCats.includes(risk.category)) continue;

        const existingForRisk = await ctx.db
          .query("evidence_items")
          .withIndex("by_risk", (q: any) => q.eq("riskId", risk._id))
          .filter((q: any) => q.eq(q.field("evidenceType"), "HISTORICAL_ANALOG"))
          .collect();
        if (existingForRisk.length >= 3) continue;
        if (existingForRisk.some((ev: any) => ev.evidenceRef === historical._id)) continue;

        await ctx.db.insert("evidence_items", {
          riskId: risk._id,
          evidenceType: "HISTORICAL_ANALOG",
          evidenceRef: historical._id,
          sourceEvidenceType: "unverified_hypothesis",
          relevance: "supporting",
          evidenceStrength: "unverified",
          verificationStatus: "unverified",
          sourcePassage: `Historical analogue from "${historical.title}" (${historical.source || "Historical record"}). Similarity score: ${match.matchScore.toFixed(2)} (${match.matchStrength}). Matching attributes: ${match.matchingAttributes.join(", ")}.`,
          addedBy: "system:historical-risk-linking",
          addedAt: now,
        });
        linkedCount++;
      }
    }

    return { linked: linkedCount };
  },
});

// Comprehensive initial risk analysis action triggered upon project publication
export const runInitialRiskAnalysis = internalMutation({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx: any, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) {
      return { status: "failed", error: "Project not found" };
    }

    // Guard against running duplicate analysis if already processing
    if (project.initialRiskAnalysisStatus === "processing") {
      const lastUpdate = project.initialRiskAnalysisUpdatedAt || 0;
      // Allow retry if stuck for more than 5 minutes
      if (Date.now() - lastUpdate < 5 * 60 * 1000) {
        return { status: "already_processing" };
      }
    }

    // Set status to processing
    await ctx.db.patch(args.projectId, {
      initialRiskAnalysisStatus: "processing",
      initialRiskAnalysisUpdatedAt: Date.now(),
      initialRiskAnalysisError: undefined,
    });

    try {
      // 1. Check document processing status
      const allDocs = await ctx.db
        .query("documents")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .collect();

      const pendingOrProcessingDocs = allDocs.filter((d: any) =>
        d.processingStatus === "pending" || d.processingStatus === "processing",
      );
      const failedDocs = allDocs.filter((d: any) => d.processingStatus === "failed");
      const completedDocs = allDocs.filter((d: any) => d.processingStatus === "completed");

      // If documents are still processing, we mark partial status and do NOT claim complete
      let isPartial = false;
      if (pendingOrProcessingDocs.length > 0) {
        isPartial = true;
      }

      // 2. Generate risk candidates using completed documents & extracted chunks
      const systemUser: AppUser = {
        authId: "system:initial-risk-analysis",
        name: "Initial Risk Analysis System",
        email: "system@risk-analysis",
        role: "analyst",
        verificationStatus: "verified",
        isBlocked: false,
        registrationCompleted: true,
        createdAt: Date.now(),
      };

      let riskResult = { created: 0, updated: 0, skipped: 0, errors: [] as string[], riskIds: [] as Id<"risks">[] };
      if (completedDocs.length > 0) {
        riskResult = await generateRiskCandidatesInternal(ctx, args.projectId, systemUser);
        // Schedule FastAPI /document-intelligence for completed documents when chunks exist
        for (const doc of completedDocs.slice(0, 5)) {
          const textChunks = await ctx.db
            .query("document_texts")
            .withIndex("by_project_document", (q: any) =>
              q.eq("projectId", args.projectId).eq("documentId", doc._id),
            )
            .collect();
          const chunkTexts = textChunks
            .sort((a: any, b: any) => a.chunkIndex - b.chunkIndex)
            .map((c: any) => c.text)
            .slice(0, 32);
          if (chunkTexts.length > 0) {
            await ctx.scheduler.runAfter(0, internal.riskInternal.callDocumentIntelligenceAction, {
              projectId: args.projectId,
              documentId: doc._id,
              documentType: doc.documentType,
              chunks: chunkTexts,
            });
          }
        }
      }

      // 3. Connect historical evidence and graph relationships
      const histResult = await (async () => {
        const allHistorical = await ctx.db.query("historical_evidence").collect();
        const projectRisks = await ctx.db
          .query("risks")
          .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
          .collect();

        let linkedCount = 0;
        const now = Date.now();

        const scoredMatches = allHistorical
          .map((historical: any) => ({
            historical,
            match: computeHistoricalMatchScore(project, historical),
          }))
          .filter((item: any) => item.match.matchScore >= MATCH_THRESHOLDS.WEAK)
          .sort((a: any, b: any) => b.match.matchScore - a.match.matchScore)
          .slice(0, 10);

        for (const { historical, match } of scoredMatches) {
          const existingRel = await ctx.db
            .query("graph_relationships")
            .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
            .filter((q: any) =>
              q.eq(q.field("relationshipType"), "RELATED_TO")
                .eq(q.field("targetType"), "historical_case")
                .eq(q.field("targetId"), historical._id),
            )
            .first();

          if (!existingRel) {
            const rationale = {
              matchScore: match.matchScore,
              matchStrength: match.matchStrength,
              matchingAttributes: match.matchingAttributes,
              contributingFactors: match.contributingFactors,
              sourceProject: project.name,
              historicalRecord: historical.title,
              autoLinked: true,
            };

            await ctx.db.insert("graph_relationships", {
              projectId: args.projectId,
              sourceType: "project",
              sourceId: args.projectId,
              targetType: "historical_case",
              targetId: historical._id,
              relationshipType: "RELATED_TO",
              evidenceRef: historical._id,
              evidenceType: "unverified_hypothesis",
              sourcePassage: JSON.stringify(rationale),
              confidence: match.matchScore,
              createdAt: now,
              createdBy: "system:historical-auto-link",
            });
            linkedCount++;
          }

          for (const risk of projectRisks) {
            const hCats = historical.relatedCategories || [];
            if (hCats.length > 0 && !hCats.includes(risk.category)) continue;

            const existingForRisk = await ctx.db
              .query("evidence_items")
              .withIndex("by_risk", (q: any) => q.eq("riskId", risk._id))
              .filter((q: any) => q.eq(q.field("evidenceType"), "HISTORICAL_ANALOG"))
              .collect();
            if (existingForRisk.length >= 3) continue;
            if (existingForRisk.some((ev: any) => ev.evidenceRef === historical._id)) continue;

            await ctx.db.insert("evidence_items", {
              riskId: risk._id,
              evidenceType: "HISTORICAL_ANALOG",
              evidenceRef: historical._id,
              sourceEvidenceType: "unverified_hypothesis",
              relevance: "supporting",
              evidenceStrength: "unverified",
              verificationStatus: "unverified",
              sourcePassage: `Historical analogue from "${historical.title}" (${historical.source || "Historical record"}). Similarity score: ${match.matchScore.toFixed(2)} (${match.matchStrength}). Matching attributes: ${match.matchingAttributes.join(", ")}.`,
              addedBy: "system:historical-risk-linking",
              addedAt: now,
            });
            linkedCount++;
          }
        }
        return { linked: linkedCount };
      })();

      // 3b. Reassess project risks transparently based on corroborated multi-source evidence
      const allProjectRisks = await ctx.db
        .query("risks")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .collect();
      const projectLocations = await ctx.db
        .query("graph_entities")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .filter((q: any) => q.eq(q.field("entityType"), "location"))
        .collect();
      const projectStakeholders = await ctx.db
        .query("graph_entities")
        .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
        .filter((q: any) => q.eq(q.field("entityType"), "stakeholder"))
        .collect();

      for (const risk of allProjectRisks) {
        if (risk.status === "REJECTED") continue;
        const evItems = await ctx.db
          .query("evidence_items")
          .withIndex("by_risk", (q: any) => q.eq("riskId", risk._id))
          .collect();
        const assessment = computeEvidenceBasedRiskAssessment({
          category: risk.category,
          evidenceItems: evItems,
          distinctLocations: projectLocations.length,
          distinctStakeholders: projectStakeholders.length,
        });
        if (
          assessment.inherentRiskScore !== risk.inherentRiskScore ||
          assessment.riskLevel !== risk.riskLevel
        ) {
          await ctx.db.patch(risk._id, {
            likelihood: assessment.likelihood,
            impact: assessment.impact,
            exposure: assessment.exposure,
            inherentRiskScore: assessment.inherentRiskScore,
            riskLevel: assessment.riskLevel,
            updatedAt: Date.now(),
          });
        }
      }

      // 4. Summarize and update project status
      let finalStatus: "completed" | "partial" | "failed" = "completed";
      if (isPartial) {
        finalStatus = "partial";
      } else if (failedDocs.length > 0 && completedDocs.length === 0 && allDocs.length > 0) {
        finalStatus = "failed";
      }

      const summary = `Initial risk analysis ${finalStatus}: ${completedDocs.length}/${allDocs.length} documents processed, ${riskResult.created} risks created, ${riskResult.updated} risks updated with supporting evidence, ${histResult.linked} historical linkages created.${pendingOrProcessingDocs.length > 0 ? ` Note: ${pendingOrProcessingDocs.length} documents still pending/processing.` : ""}${failedDocs.length > 0 ? ` ${failedDocs.length} documents failed extraction.` : ""}`;

      await ctx.db.patch(args.projectId, {
        initialRiskAnalysisStatus: finalStatus,
        initialRiskAnalysisUpdatedAt: Date.now(),
        initialRiskAnalysisSummary: summary,
        initialRiskAnalysisError: riskResult.errors.length > 0 ? riskResult.errors.join("; ") : undefined,
      });

      return {
        status: finalStatus,
        summary,
        risksCreated: riskResult.created,
        risksUpdated: riskResult.updated,
        historicalLinked: histResult.linked,
      };
    } catch (e) {
      const errorMsg = (e as Error).message || "Unknown error during initial risk analysis";
      await ctx.db.patch(args.projectId, {
        initialRiskAnalysisStatus: "failed",
        initialRiskAnalysisUpdatedAt: Date.now(),
        initialRiskAnalysisError: errorMsg,
      });
      return { status: "failed", error: errorMsg };
    }
  },
});

import { v } from "convex/values";
import { httpAction, internalMutation, mutation, query } from "./_generated/server";
import { authComponent } from "./auth";
import { internal } from "./_generated/api";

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

/**
 * Normalize a PAIMANA project record into historical_evidence format.
 * Preserves all source provenance and never invents missing values.
 */
export function normalizePaimanaRecord(record: any): {
  title: string;
  source: string;
  content: string;
  relatedCategories: string[];
  infrastructureTypes: string[];
  date: string | null;
} {
  // Build content from all available fields
  const contentParts: string[] = [];

  contentParts.push(`Project Name: ${record.project_name || "Unknown"}`);
  contentParts.push(`State: ${record.state || "Unknown"}`);

  if (record.agency) {
    contentParts.push(`Agency: ${record.agency}`);
  }
  if (record.ministry) {
    contentParts.push(`Ministry: ${record.ministry}`);
  }
  if (record.sector) {
    contentParts.push(`Sector: ${record.sector}`);
  }
  if (record.project_code) {
    contentParts.push(`Project Code: ${record.project_code}`);
  }
  if (record.project_serial_number) {
    contentParts.push(`Serial Number: ${record.project_serial_number}`);
  }
  if (record.approval_date) {
    contentParts.push(`Approval Date: ${record.approval_date}`);
  }
  if (record.original_start_date) {
    contentParts.push(`Original Start Date: ${record.original_start_date}`);
  }
  if (record.original_completion_date) {
    contentParts.push(`Original Completion Date: ${record.original_completion_date}`);
  }
  if (record.revised_completion_date) {
    contentParts.push(`Revised Completion Date: ${record.revised_completion_date}`);
  }
  if (record.original_cost_crore !== null && record.original_cost_crore !== undefined) {
    contentParts.push(`Original Cost (Crore): ${record.original_cost_crore}`);
  }
  if (record.revised_cost_crore !== null && record.revised_cost_crore !== undefined) {
    contentParts.push(`Revised Cost (Crore): ${record.revised_cost_crore}`);
  }
  if (record.cumulative_expenditure_crore !== null && record.cumulative_expenditure_crore !== undefined) {
    contentParts.push(`Cumulative Expenditure (Crore): ${record.cumulative_expenditure_crore}`);
  }
  if (record.physical_progress_percentage !== null && record.physical_progress_percentage !== undefined) {
    contentParts.push(`Physical Progress (%): ${record.physical_progress_percentage}`);
  }

  // Include source text if available
  if (record.source_text) {
    contentParts.push(`Source Text: ${record.source_text}`);
  }

  // Determine infrastructure type from project name/sector
  const infrastructureTypes: string[] = [];
  const name = (record.project_name || "").toLowerCase();
  const sector = (record.sector || "").toLowerCase();

  if (name.includes("transmission") || name.includes("power") || sector.includes("transmission")) {
    infrastructureTypes.push("power_transmission");
  }
  if (name.includes("railway") || name.includes("rail") || name.includes("metro") || sector.includes("railway")) {
    infrastructureTypes.push("railway");
  }
  if (name.includes("road") || name.includes("highway") || name.includes("nh-") || sector.includes("road")) {
    infrastructureTypes.push("road_highway");
  }
  if (name.includes("water") || name.includes("sewerage") || sector.includes("water")) {
    infrastructureTypes.push("water_supply");
  }
  if (name.includes("gas") || name.includes("pipeline") || name.includes("petroleum")) {
    infrastructureTypes.push("gas_pipeline");
  }
  if (name.includes("metal") || name.includes("mineral") || name.includes("steel") || name.includes("nmdc")) {
    infrastructureTypes.push("mining_metallurgy");
  }
  if (name.includes("hospital") || name.includes("hospital") || name.includes("health")) {
    infrastructureTypes.push("healthcare");
  }
  if (name.includes("industrial") || name.includes("manufacturing") || name.includes("cluster")) {
    infrastructureTypes.push("industrial_corridor");
  }
  if (name.includes("airport") || name.includes("atf")) {
    infrastructureTypes.push("airport_aviation");
  }
  if (name.includes("refinery") || name.includes("petrochemical")) {
    infrastructureTypes.push("refinery_petrochemical");
  }

  // Deduplicate
  const uniqueInfraTypes = [...new Set(infrastructureTypes)];

  // Map to risk categories based on sector/infrastructure type
  const relatedCategories: string[] = [];
  if (uniqueInfraTypes.some(t => ["power_transmission", "gas_pipeline", "refinery_petrochemical", "mining_metallurgy"].includes(t))) {
    relatedCategories.push("environmental");
    relatedCategories.push("technical");
  }
  if (uniqueInfraTypes.some(t => ["railway", "road_highway", "airport_aviation", "water_supply"].includes(t))) {
    relatedCategories.push("social");
    relatedCategories.push("technical");
  }
  if (uniqueInfraTypes.some(t => ["industrial_corridor", "mining_metallurgy"].includes(t))) {
    relatedCategories.push("financial");
    relatedCategories.push("legal");
  }

  // Always include general categories for infrastructure projects
  if (relatedCategories.length === 0) {
    relatedCategories.push("environmental", "social", "technical", "financial", "legal");
  }

  const uniqueCategories = [...new Set(relatedCategories)];

  // Determine date from available fields
  let date: string | null = null;
  if (record.original_completion_date) {
    date = record.original_completion_date;
  } else if (record.revised_completion_date) {
    date = record.revised_completion_date;
  } else if (record.original_start_date) {
    date = record.original_start_date;
  } else if (record.approval_date) {
    date = record.approval_date;
  }

  // Title: use project name truncated
  const title = record.project_name
    ? record.project_name.slice(0, 200)
    : `PAIMANA Project ${record.project_serial_number || "Unknown"}`;

  // Source: PAIMANA report with page and section
  const source = `PAIMANA ${record.report_month} (page ${record.pdf_page}, ${record.report_section}, serial ${record.project_serial_number})`;

  return {
    title,
    source,
    content: contentParts.join("\n"),
    relatedCategories: uniqueCategories,
    infrastructureTypes: uniqueInfraTypes.length > 0 ? uniqueInfraTypes : ["infrastructure"],
    date,
  };
}

/**
 * Check if a historical evidence record already exists for this PAIMANA project.
 * Uses project name + serial number + report month as deduplication key.
 */
export async function checkDuplicate(
  ctx: any,
  reportMonth: string,
  projectSerialNumber: number | null,
  projectName: string,
): Promise<string | null> {
  const allEvidence = await ctx.db.query("historical_evidence").collect();

  for (const ev of allEvidence) {
    // Check if this evidence was created from the same PAIMANA record
    if (
      ev.source.includes(reportMonth) &&
      ev.source.includes(`serial ${projectSerialNumber}`) &&
      ev.title.toLowerCase().includes(projectName.toLowerCase().slice(0, 50))
    ) {
      return ev._id;
    }
  }
  return null;
}

async function performHistoricalEvidenceIngestionInner(
  ctx: any,
  args: {
    records: Array<{
      report_name: string;
      report_month: string;
      pdf_page: number;
      report_section: string;
      project_serial_number: number | null;
      project_code: string | null;
      project_name: string;
      state: string;
      agency: string | null;
      ministry: string | null;
      sector: string | null;
      approval_date: string | null;
      original_start_date: string | null;
      original_completion_date: string | null;
      revised_completion_date: string | null;
      original_cost_crore: number | null;
      revised_cost_crore: number | null;
      cumulative_expenditure_crore: number | null;
      physical_progress_percentage: number | null;
      extraction_status: string;
      source_text: string;
    }>;
  },
): Promise<{ created: number; skipped: number; errors: string[]; evidenceIds: string[] }> {
  let created = 0;
  let skipped = 0;
  const errors: string[] = [];
  const evidenceIds: string[] = [];

  for (const record of args.records) {
    try {
      const existingId = await checkDuplicate(
        ctx,
        record.report_month,
        record.project_serial_number,
        record.project_name,
      );

      if (existingId) {
        skipped++;
        evidenceIds.push(existingId);
        continue;
      }

      const normalized = normalizePaimanaRecord(record);

      const evidenceId = await ctx.db.insert("historical_evidence", {
        title: normalized.title,
        source: normalized.source,
        content: normalized.content,
        relatedCategories: normalized.relatedCategories,
        infrastructureTypes: normalized.infrastructureTypes,
        date: normalized.date,
        fetchedAt: Date.now(),
      });

      created++;
      evidenceIds.push(evidenceId);
    } catch (e) {
      errors.push(`Failed to ingest record ${record.project_serial_number}: ${(e as Error).message}`);
    }
  }

  return { created, skipped, errors, evidenceIds };
}

const PAIMANA_INGESTION_RECORD = v.object({
  report_name: v.string(),
  report_month: v.string(),
  pdf_page: v.number(),
  report_section: v.string(),
  project_serial_number: v.union(v.number(), v.null()),
  project_code: v.union(v.string(), v.null()),
  project_name: v.string(),
  state: v.string(),
  agency: v.union(v.string(), v.null()),
  ministry: v.union(v.string(), v.null()),
  sector: v.union(v.string(), v.null()),
  approval_date: v.union(v.string(), v.null()),
  original_start_date: v.union(v.string(), v.null()),
  original_completion_date: v.union(v.string(), v.null()),
  revised_completion_date: v.union(v.string(), v.null()),
  original_cost_crore: v.union(v.number(), v.null()),
  revised_cost_crore: v.union(v.number(), v.null()),
  cumulative_expenditure_crore: v.union(v.number(), v.null()),
  physical_progress_percentage: v.union(v.number(), v.null()),
  extraction_status: v.string(),
  source_text: v.string(),
});

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    let dummy = 0;
    for (let i = 0; i < b.length; i++) dummy |= b.charCodeAt(i);
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonError(status: number, error: string, details?: string) {
  return new Response(
    JSON.stringify(details ? { error, details } : { error }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

function jsonOk(body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

export const ingestPaimanaHistoricalEvidenceHandler = httpAction(async (ctx: any, request: Request): Promise<Response> => {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    return jsonError(401, "Missing Authorization header");
  }

  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer" || parts[1].length === 0) {
    return jsonError(401, "Malformed Authorization header", "Expected format: 'Bearer <token>'");
  }

  const expectedKey = process.env.PAIMANA_INGESTION_API_KEY;
  if (!expectedKey) {
    return jsonError(503, "Service unavailable", "Historical evidence ingestion is not configured");
  }

  if (!timingSafeEqual(parts[1], expectedKey)) {
    return jsonError(401, "Invalid API key");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }

  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return jsonError(400, "Request body must be a JSON object");
  }

  const payload = body as Record<string, unknown>;

  const records = payload.records;
  if (!Array.isArray(records)) {
    return jsonError(400, "Invalid payload", "records must be an array");
  }

  if (records.length === 0) {
    return jsonError(400, "Invalid payload", "records array cannot be empty");
  }

  if (records.length > 1000) {
    return jsonError(400, "Invalid payload", "records exceeds maximum of 1000 items");
  }

  for (const record of records) {
    const r = record as Record<string, unknown>;
    if (typeof r.report_name !== "string" || r.report_name.length === 0) {
      return jsonError(400, "Invalid payload", `records[${records.indexOf(record as any)}].report_name must be a non-empty string`);
    }
    if (typeof r.report_month !== "string" || r.report_month.length === 0) {
      return jsonError(400, "Invalid payload", `records[${records.indexOf(record as any)}].report_month must be a non-empty string`);
    }
    if (typeof r.pdf_page !== "number" || r.pdf_page <= 0) {
      return jsonError(400, "Invalid payload", `records[${records.indexOf(record as any)}].pdf_page must be a positive number`);
    }
    if (typeof r.report_section !== "string" || r.report_section.length === 0) {
      return jsonError(400, "Invalid payload", `records[${records.indexOf(record as any)}].report_section must be a non-empty string`);
    }
    if (typeof r.project_name !== "string" || r.project_name.length === 0) {
      return jsonError(400, "Invalid payload", `records[${records.indexOf(record as any)}].project_name must be a non-empty string`);
    }
    if (typeof r.state !== "string" || r.state.length === 0) {
      return jsonError(400, "Invalid payload", `records[${records.indexOf(record as any)}].state must be a non-empty string`);
    }
    if (typeof r.source_text !== "string") {
      return jsonError(400, "Invalid payload", `records[${records.indexOf(record as any)}].source_text must be a string`);
    }
    if (typeof r.extraction_status !== "string") {
      return jsonError(400, "Invalid payload", `records[${records.indexOf(record as any)}].extraction_status must be a string`);
    }
    if (r.project_serial_number !== null && typeof r.project_serial_number !== "number") {
      return jsonError(400, "Invalid payload", `records[${records.indexOf(record as any)}].project_serial_number must be a number or null`);
    }
  }

  try {
    const result = await ctx.runMutation(internal.historicalEvidence.performHistoricalEvidenceIngestion, {
      records: records as any,
    });

    return jsonOk({
      status: "success",
      created: result.created,
      skipped: result.skipped,
      errors: result.errors,
      evidenceIds: result.evidenceIds,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return jsonError(500, "Failed to ingest historical evidence", message);
  }
});

export const performHistoricalEvidenceIngestion = internalMutation({
  args: {
    records: v.array(PAIMANA_INGESTION_RECORD),
  },
  handler: performHistoricalEvidenceIngestionInner,
});

export const ingestPaimanaHistoricalEvidence = mutation({
  args: {
    records: v.array(PAIMANA_INGESTION_RECORD),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    return performHistoricalEvidenceIngestionInner(ctx, args);
  },
});

export const getHistoricalEvidence = query({
  args: {
    infrastructureType: v.optional(v.string()),
    category: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    let evidence = await ctx.db
      .query("historical_evidence")
      .collect();

    // Filter by infrastructure type
    if (args.infrastructureType) {
      evidence = evidence.filter((e: any) =>
        e.infrastructureTypes?.includes(args.infrastructureType),
      );
    }

    // Filter by category
    if (args.category) {
      evidence = evidence.filter((e: any) =>
        e.relatedCategories?.includes(args.category),
      );
    }

    // Sort by fetchedAt descending (most recent first)
    evidence.sort((a: any, b: any) => b.fetchedAt - a.fetchedAt);

    // Apply limit
    const limit = args.limit ?? 50;
    evidence = evidence.slice(0, limit);

    return evidence;
  },
});

export const getHistoricalEvidenceById = query({
  args: { evidenceId: v.id("historical_evidence") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const evidence = await ctx.db.get(args.evidenceId);
    if (!evidence) throw new Error("Historical evidence not found");

    return evidence;
  },
});

export const deleteHistoricalEvidence = mutation({
  args: { evidenceId: v.id("historical_evidence") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);

    const evidence = await ctx.db.get(args.evidenceId);
    if (!evidence) throw new Error("Historical evidence not found");

    await ctx.db.delete(args.evidenceId);

    return { success: true };
  },
});
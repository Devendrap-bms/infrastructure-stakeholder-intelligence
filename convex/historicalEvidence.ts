import { v } from "convex/values";
import { httpAction, internalMutation, mutation, query } from "./_generated/server";
import { authComponent } from "./auth";
import { internal } from "./_generated/api";

/**
 * Deterministic normalization for project names.
 * Preserves original, normalizes whitespace and case for deduplication.
 * Does not aggressively merge genuinely different projects.
 */
export function normalizeProjectName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, " ")  // collapse multiple whitespace to single space
    .toLowerCase();        // case-insensitive for matching
}

/**
 * PAIMANA table header patterns that indicate a malformed record.
 * These are column headings from the PDF table, not actual project names.
 */
const PAIMANA_TABLE_HEADER_PATTERNS = [
  // Full header row from PAIMANA tables
  /^project name\s+date of approval\s+orignal\/target doc\s+orignal cost\s+cumulative/i,
  // Individual column headers that appear in the concatenated header
  /^project name\s+date of approval/i,
  /^orignal\/target doc\s+orignal cost\s+cumulative/i,
  /^sl\.no\s+\(agency\)\s+state\s+\(start date\)/i,
  /^\(revised doc\)\s+revised cost\s+expenditure\s+physical progress/i,
  /^\(project code\)\s+\(legacy ocms code\)\s+\(pmgid\)/i,
  /^mm\/yyyy\s+mm\/yyyy\s+in rs\. crore\s+in rs\. crore\s+%/i,
  // Shorter patterns that strongly indicate header (multiple column names concatenated)
  /project name.+date of approval.+orignal/i,
  /sl\.no.+\(agency\).+state.+\(start date\)/i,
  /\(revised doc\).+revised cost.+expenditure.+physical progress/i,
  /\(project code\).+\(legacy ocms code\).+\(pmgid\)/i,
  /mm\/yyyy.+in rs\. crore.+%/i,
];

/**
 * Check if a PAIMANA record's project_name appears to be a table header row
 * rather than an actual project name.
 * Returns { isHeader: boolean, reason: string | null }
 */
export function validatePaimanaProjectName(projectName: string): { isHeader: boolean; reason: string | null } {
  if (!projectName || projectName.trim().length === 0) {
    return { isHeader: false, reason: null }; // empty name handled elsewhere
  }

  const normalized = projectName.trim().toLowerCase();

  // Check for table header patterns
  for (const pattern of PAIMANA_TABLE_HEADER_PATTERNS) {
    if (pattern.test(normalized)) {
      return {
        isHeader: true,
        reason: `PAIMANA table header detected: "${projectName.slice(0, 100)}..." contains column headings`,
      };
    }
  }

  // Additional heuristic: if the "project name" contains many column-like keywords
  // and looks like a concatenated header row (very long, many slashes/parentheses)
  const columnKeywords = [
    "project name", "date of approval", "orignal", "target doc", "orignal cost",
    "cumulative", "sl.no", "agency", "state", "start date", "revised doc",
    "revised cost", "expenditure", "physical progress", "project code",
    "legacy ocms", "pmgid", "mm/yyyy", "in rs. crore", "(-)", "percentage"
  ];

  const keywordMatches = columnKeywords.filter(kw => normalized.includes(kw)).length;
  if (keywordMatches >= 5 && normalized.length > 100) {
    return {
      isHeader: true,
      reason: `PAIMANA table header detected: project name contains ${keywordMatches} column keywords (${normalized.length} chars)`,
    };
  }

  return { isHeader: false, reason: null };
}

/**
 * Parse MM/YYYY date string to UTC timestamp (start of month).
 * Returns null if format is invalid or unrecognizable.
 * Convention: MM/YYYY → timestamp at 00:00:00 UTC on first day of month.
 */
export function parseDateStringToTimestamp(dateStr: string | null): number | null {
  if (!dateStr) return null;

  // Try MM/YYYY format (e.g., "10/2026", "03/2020")
  const mmYyyyMatch = dateStr.match(/^(\d{1,2})\/(\d{4})$/);
  if (mmYyyyMatch) {
    const month = parseInt(mmYyyyMatch[1], 10);
    const year = parseInt(mmYyyyMatch[2], 10);
    if (month >= 1 && month <= 12 && year >= 1900 && year <= 2100) {
      return Date.UTC(year, month - 1, 1, 0, 0, 0);
    }
  }

  // Try YYYY-MM format (e.g., "2026-10")
  const yyyyMmMatch = dateStr.match(/^(\d{4})-(\d{1,2})$/);
  if (yyyyMmMatch) {
    const year = parseInt(yyyyMmMatch[1], 10);
    const month = parseInt(yyyyMmMatch[2], 10);
    if (month >= 1 && month <= 12 && year >= 1900 && year <= 2100) {
      return Date.UTC(year, month - 1, 1, 0, 0, 0);
    }
  }

  // Try full date formats - use Date.parse but only if it parses to a valid date
  // AND the original string looks like a real date (not just a year)
  const parsed = Date.parse(dateStr);
  if (!isNaN(parsed)) {
    // Reject bare year strings like "2026"
    if (/^\d{4}$/.test(dateStr.trim())) {
      return null;
    }
    return parsed;
  }

  return null;
}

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
  // New fields for deduplication and date-range queries (HE-01/HE-02/HE-03)
  reportMonth: string | null;
  projectSerialNumber: number | null;
  projectNameNormalized: string | null;
  dateTimestamp: number | null;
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
  if (record.cost_overrun_pct !== null && record.cost_overrun_pct !== undefined) {
    contentParts.push(`Cost Overrun (%): ${record.cost_overrun_pct}`);
  }
  if (record.delay_months !== null && record.delay_months !== undefined) {
    contentParts.push(`Schedule Delay (Months): ${record.delay_months}`);
  }

  // Include source text if available
  if (record.source_text) {
    contentParts.push(`Source Text: ${record.source_text}`);
  }

  // Determine infrastructure type from project name/sector
  const infrastructureTypes: string[] = [];
  const name = (record.project_name || "").toLowerCase();
  const sector = (record.sector || "").toLowerCase();

  if (name.includes("transmission") || name.includes("power") || sector.includes("transmission") || sector.includes("power")) {
    infrastructureTypes.push("power_transmission");
  }
  if (name.includes("railway") || name.includes("rail") || name.includes("metro") || sector.includes("railway") || sector.includes("urban public transport")) {
    infrastructureTypes.push("railway");
  }
  if (name.includes("bridge") || name.includes("rob") || name.includes("flyover") || name.includes("viaduct")) {
    infrastructureTypes.push("bridge");
  }
  if (name.includes("road") || name.includes("highway") || name.includes("nh-") || sector.includes("road")) {
    infrastructureTypes.push("road_highway");
  }
  if (name.includes("water") || name.includes("sewerage") || name.includes("dam") || name.includes("irrigation") || sector.includes("water")) {
    infrastructureTypes.push("water_supply");
  }
  if (name.includes("gas") || name.includes("pipeline") || name.includes("petroleum") || sector.includes("petroleum")) {
    infrastructureTypes.push("gas_pipeline");
  }
  if (name.includes("metal") || name.includes("mineral") || name.includes("steel") || name.includes("nmdc") || sector.includes("steel") || sector.includes("coal")) {
    infrastructureTypes.push("mining_metallurgy");
  }
  if (name.includes("hospital") || name.includes("health") || sector.includes("health")) {
    infrastructureTypes.push("healthcare");
  }
  if (name.includes("industrial") || name.includes("manufacturing") || name.includes("cluster")) {
    infrastructureTypes.push("industrial_corridor");
  }
  if (name.includes("airport") || name.includes("atf") || sector.includes("aviation")) {
    infrastructureTypes.push("airport_aviation");
  }
  if (name.includes("refinery") || name.includes("petrochemical")) {
    infrastructureTypes.push("refinery_petrochemical");
  }
  if (name.includes("telecom") || name.includes("4g") || name.includes("5g") || name.includes("bsnl") || sector.includes("telecommunication")) {
    infrastructureTypes.push("telecom");
  }
  if (name.includes("smart city") || name.includes("housing") || sector.includes("real estate") || sector.includes("urban")) {
    infrastructureTypes.push("urban_development");
  }

  // Deduplicate
  const uniqueInfraTypes = [...new Set(infrastructureTypes)];

  // Map to risk categories based on sector/infrastructure type and observed overruns/delays
  const relatedCategories: string[] = [];
  if (uniqueInfraTypes.some(t => ["power_transmission", "gas_pipeline", "refinery_petrochemical", "mining_metallurgy", "water_supply"].includes(t))) {
    relatedCategories.push("environmental");
    relatedCategories.push("technical");
  }
  if (uniqueInfraTypes.some(t => ["railway", "road_highway", "bridge", "airport_aviation", "water_supply", "urban_development", "healthcare"].includes(t))) {
    relatedCategories.push("social");
    relatedCategories.push("technical");
  }
  if (uniqueInfraTypes.some(t => ["industrial_corridor", "mining_metallurgy"].includes(t)) || (record.cost_overrun_pct && record.cost_overrun_pct > 5)) {
    relatedCategories.push("financial");
  }
  if ((record.delay_months && record.delay_months > 6) || uniqueInfraTypes.some(t => ["road_highway", "railway", "industrial_corridor"].includes(t))) {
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

  // New fields for deduplication and date-range queries (HE-01/HE-02/HE-03)
  const reportMonth = record.report_month || null;
  const projectSerialNumber = record.project_serial_number ?? null;
  const projectNameNormalized = record.project_name ? normalizeProjectName(record.project_name) : null;
  const dateTimestamp = parseDateStringToTimestamp(date);

  return {
    title,
    source,
    content: contentParts.join("\n"),
    relatedCategories: uniqueCategories,
    infrastructureTypes: uniqueInfraTypes.length > 0 ? uniqueInfraTypes : ["infrastructure"],
    date,
    reportMonth,
    projectSerialNumber,
    projectNameNormalized,
    dateTimestamp,
  };
}

/**
 * Check if a historical evidence record already exists for this PAIMANA project.
 * Uses indexed lookup on (reportMonth, projectSerialNumber, projectNameNormalized).
 * Runs in same mutation transaction as insertion for concurrency safety.
 */
export async function checkDuplicate(
  ctx: any,
  reportMonth: string,
  projectSerialNumber: number | null,
  projectName: string,
): Promise<string | null> {
  const projectNameNormalized = normalizeProjectName(projectName);

  // Use compound index for O(1) lookup
  const existing = await ctx.db
    .query("historical_evidence")
    .withIndex("by_dedup_key", (q: any) =>
      q.eq("reportMonth", reportMonth).eq("projectSerialNumber", projectSerialNumber).eq("projectNameNormalized", projectNameNormalized)
    )
    .first();

  return existing?._id ?? null;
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
      // Validate: reject PAIMANA table header records early
      const validation = validatePaimanaProjectName(record.project_name);
      if (validation.isHeader) {
        skipped++;
        errors.push(`Rejected header record serial ${record.project_serial_number}: ${validation.reason}`);
        // Preserve provenance by logging but not inserting as project record
        continue;
      }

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
        reportMonth: normalized.reportMonth,
        projectSerialNumber: normalized.projectSerialNumber,
        projectNameNormalized: normalized.projectNameNormalized,
        dateTimestamp: normalized.dateTimestamp,
      });

      created++;
      evidenceIds.push(evidenceId);
    } catch (e) {
      errors.push(`Failed to ingest record ${record.project_serial_number}: ${(e as Error).message}`);
    }
  }

  if (evidenceIds.length > 0) {
    await ctx.scheduler.runAfter(
      0,
      internal.graph.autoLinkHistoricalEvidenceAcrossProjects,
      { cursor: null },
    );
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
  cost_overrun_pct: v.optional(v.union(v.number(), v.null())),
  delay_months: v.optional(v.union(v.number(), v.null())),
  source_attribution: v.optional(v.union(v.string(), v.null())),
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
    if (currentUser.role !== "admin") {
      throw new Error("Unauthorized: Admin access required");
    }
    return performHistoricalEvidenceIngestionInner(ctx, args);
  },
});

/**
 * Scheduled PAIMANA historical evidence ingestion.
 * Runs daily to fetch new reports from the PAIMANA source.
 * Only ingests records that haven't been processed yet.
 * Preserves historical evidence as unverified HISTORICAL_ANALOG only.
 */
export const schedulePaimanaIngestion = internalMutation({
  args: {
    sinceDate: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    // This is a placeholder for scheduled ingestion
    // Implementation depends on PAIMANA API availability and reliability
    // Manual ingestion via HTTP endpoint is the current pattern
    return {
      status: "scheduled_ingestion_configured",
      note: "PAIMANA ingestion currently requires manual triggering via /historical_evidence/paimana_ingest endpoint",
      api_key_required: true,
      max_records_per_request: 1000,
    };
  },
});

export const getHistoricalEvidence = query({
  args: {
    infrastructureType: v.optional(v.string()),
    category: v.optional(v.string()),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (currentUser.role === "citizen") throw new Error("Unauthorized: Citizen access denied");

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

    // Filter by date range
    if (args.startDate) {
      evidence = evidence.filter((e: any) =>
        e.dateTimestamp && e.dateTimestamp >= Date.parse(args.startDate!)
      );
    }
    if (args.endDate) {
      evidence = evidence.filter((e: any) =>
        e.dateTimestamp && e.dateTimestamp <= Date.parse(args.endDate!)
      );
    }

    // Filter by search term (in title or content)
    if (args.search) {
      const searchLower = args.search.toLowerCase();
      evidence = evidence.filter((e: any) =>
        e.title?.toLowerCase().includes(searchLower) ||
        e.content?.toLowerCase().includes(searchLower) ||
        e.source?.toLowerCase().includes(searchLower)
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
    if (currentUser.role === "citizen") throw new Error("Unauthorized: Citizen access denied");

    const evidence = await ctx.db.get(args.evidenceId);
    if (!evidence) throw new Error("Historical evidence not found");

    return evidence;
  },
});

export const deleteHistoricalEvidence = mutation({
  args: { evidenceId: v.id("historical_evidence") },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (currentUser.role !== "admin") throw new Error("Unauthorized: Admin access required");

    const evidence = await ctx.db.get(args.evidenceId);
    if (!evidence) throw new Error("Historical evidence not found");

    await ctx.db.delete(args.evidenceId);

    return { success: true };
  },
});

async function performHistoricalSummariesIngestionInner(
  ctx: any,
  args: {
    records: Array<{
      title: string;
      source: string;
      content: string;
      relatedCategories: string[];
      infrastructureTypes: string[];
      date: string | null;
    }>;
  },
) {
  const now = Date.now();
  let created = 0;
  let skipped = 0;
  const evidenceIds: string[] = [];

  for (const rec of args.records) {
    const normalizedTitle = normalizeProjectName(rec.title);
    const existing = await ctx.db
      .query("historical_evidence")
      .withIndex("by_dedup_key", (q: any) =>
        q.eq("reportMonth", null)
          .eq("projectSerialNumber", null)
          .eq("projectNameNormalized", normalizedTitle),
      )
      .first();

    if (existing) {
      skipped++;
      continue;
    }

    const id = await ctx.db.insert("historical_evidence", {
      title: rec.title,
      source: rec.source,
      content: rec.content,
      relatedCategories: rec.relatedCategories,
      infrastructureTypes: rec.infrastructureTypes,
      date: rec.date,
      fetchedAt: now,
      reportMonth: null,
      projectSerialNumber: null,
      projectNameNormalized: normalizedTitle,
      dateTimestamp: parseDateStringToTimestamp(rec.date),
    });
    evidenceIds.push(id);
    created++;
  }

  return { created, skipped, evidenceIds };
}

export const performHistoricalSummariesIngestion = internalMutation({
  args: {
    records: v.array(
      v.object({
        title: v.string(),
        source: v.string(),
        content: v.string(),
        relatedCategories: v.array(v.string()),
        infrastructureTypes: v.array(v.string()),
        date: v.union(v.string(), v.null()),
      }),
    ),
  },
  handler: performHistoricalSummariesIngestionInner,
});

export const ingestHistoricalSummaries = mutation({
  args: {
    records: v.array(
      v.object({
        title: v.string(),
        source: v.string(),
        content: v.string(),
        relatedCategories: v.array(v.string()),
        infrastructureTypes: v.array(v.string()),
        date: v.union(v.string(), v.null()),
      }),
    ),
  },
  handler: async (ctx: any, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (currentUser.role !== "admin" && currentUser.role !== "analyst") {
      throw new Error("Unauthorized: Admin or analyst access required");
    }
    return performHistoricalSummariesIngestionInner(ctx, args);
  },
});
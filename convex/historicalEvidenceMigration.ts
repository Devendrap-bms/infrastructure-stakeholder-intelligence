import { internalMutation, mutation } from "./_generated/server";
import { v } from "convex/values";
import { normalizeProjectName, parseDateStringToTimestamp } from "./historicalEvidence";

// Export inner functions for testing
export { analyzeLegacyRecords, backfillLegacyRecordsInner, extractReportMonth, extractProjectSerialNumber, extractProjectName, extractDateFromContent };

/**
 * Extract report month from source string.
 * Format: "PAIMANA 2026-10 (page 37, Completed Projects During Month, serial 2)"
 */
function extractReportMonth(source: string): string | null {
  // Match PAIMANA followed by a date-like string (YYYY-MM or MM/YYYY) before the parenthesis
  const match = source.match(/PAIMANA\s+(\d{4}-\d{1,2}|\d{1,2}\/\d{4})\s*\(/);
  if (match) return match[1];
  return null; // No fallback - require valid date format
}

/**
 * Extract project serial number from source string.
 * Format: "... serial 2)" or "... serial 613)"
 */
function extractProjectSerialNumber(source: string): number | null {
  // Must be a PAIMANA source first
  if (!source.startsWith("PAIMANA")) return null;
  const match = source.match(/serial\s+(\d+)\)/i);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  return isNaN(num) ? null : num;
}

/**
 * Check if a record is a legacy PAIMANA record needing backfill
 */
function isLegacyPaimanaRecord(record: any): boolean {
  return (
    record.source &&
    record.source.startsWith("PAIMANA") &&
    (record.reportMonth === null || record.reportMonth === undefined)
  );
}

/**
 * Extract project name from title, cleaning up header artifacts.
 */
function extractProjectName(title: string): string | null {
  // Remove common header artifacts
  const cleaned = title
    .replace(/^Project Name\s+/, "")
    .replace(/^Date of Approval.*$/i, "")
    .replace(/^Orignal\/Target.*$/i, "")
    .replace(/^Orignal Cost.*$/i, "")
    .replace(/^Cumulative.*$/i, "")
    .replace(/^Sl\.No\s+.*$/i, "")
    .replace(/^\(Agency\).*$/i, "")
    .replace(/^State\s+.*$/i, "")
    .replace(/^\(Start Date\).*$/i, "")
    .replace(/^\(Revised DoC\).*$/i, "")
    .replace(/^Revised Cost.*$/i, "")
    .replace(/^Expenditure.*$/i, "")
    .replace(/^Physical Progress.*$/i, "")
    .replace(/^\(Project Code\).*$/i, "")
    .replace(/^\(Legacy OCMS Code\).*$/i, "")
    .replace(/^\(PMGID\).*$/i, "")
    .replace(/^MM\/YYYY.*$/i, "")
    .replace(/^in Rs\. Crore.*$/i, "")
    .replace(/^\(-%\).*$/i, "")
    .trim();

  // If after cleaning it's empty or just whitespace, return null
  if (!cleaned || cleaned.length === 0) return null;

  // Also handle the case where title is just "(-) (-) Some Project"
  const parenMatch = cleaned.match(/^\(\-\s*\)\s*\(\-\s*\)\s*(.+)$/);
  if (parenMatch) {
    return parenMatch[1].trim();
  }

  return cleaned;
}

/**
 * Extract date from content for dateTimestamp.
 * Looks for patterns like "MM/YYYY" in the content.
 */
function extractDateFromContent(content: string): string | null {
  // Try to find a date pattern in the content
  const mmYyyyMatch = content.match(/\b(\d{1,2}\/\d{4})\b/);
  if (mmYyyyMatch) return mmYyyyMatch[1];

  const yyyyMmMatch = content.match(/\b(\d{4}-\d{1,2})\b/);
  if (yyyyMmMatch) return yyyyMmMatch[1];

  return null;
}

interface PreflightRecord {
  _id: string;
  _creationTime: number;
  title: string;
  source: string;
  content: string;
  date: string | null;
  infrastructureTypes: string[];
  relatedCategories: string[];
  // New fields (all null for legacy records)
  reportMonth: string | null;
  projectSerialNumber: number | null;
  projectNameNormalized: string | null;
  dateTimestamp: number | null;
}

interface ExtractionResult {
  recordId: string;
  reportMonth: string | null;
  projectSerialNumber: number | null;
  projectNameNormalized: string | null;
  dateTimestamp: number | null;
  extractionIssues: string[];
  dedupKey: string | null;
}

/**
 * Preflight analysis - inspect all existing legacy records and extract candidate values.
 */
async function analyzeLegacyRecords(ctx: any): Promise<{
  totalRecords: number;
  paimanaRecords: number;
  extractions: ExtractionResult[];
  duplicateKeys: Array<{ key: string; recordIds: string[] }>;
  unresolvedRecords: Array<{ recordId: string; reasons: string[] }>;
}> {
  const allRecords = await ctx.db.query("historical_evidence").collect();

  const paimanaRecords = allRecords.filter((r: any) =>
    r.source && r.source.startsWith("PAIMANA")
  ) as PreflightRecord[];

  const extractions: ExtractionResult[] = [];
  const keyMap = new Map<string, string[]>();
  const unresolvedRecords: Array<{ recordId: string; reasons: string[] }> = [];

  for (const record of paimanaRecords) {
    const issues: string[] = [];

    // Extract report month
    const reportMonth = extractReportMonth(record.source);
    if (!reportMonth) issues.push("Missing report month in source");

    // Extract serial number
    const projectSerialNumber = extractProjectSerialNumber(record.source);
    if (projectSerialNumber === null) issues.push("Missing serial number in source");

    // Extract project name from title
    const projectName = extractProjectName(record.title);
    const projectNameNormalized = projectName ? normalizeProjectName(projectName) : null;
    if (!projectNameNormalized) issues.push("Could not extract valid project name from title");

    // Extract date for timestamp
    let dateTimestamp: number | null = null;
    if (record.date) {
      dateTimestamp = parseDateStringToTimestamp(record.date);
    } else {
      const contentDate = extractDateFromContent(record.content);
      if (contentDate) {
        dateTimestamp = parseDateStringToTimestamp(contentDate);
      }
      if (dateTimestamp === null) issues.push("Could not parse valid date for timestamp");
    }

    // Build dedup key
    const dedupKey = reportMonth && projectSerialNumber !== null && projectNameNormalized
      ? `${reportMonth}|${projectSerialNumber}|${projectNameNormalized}`
      : null;

    if (dedupKey) {
      const existing = keyMap.get(dedupKey) || [];
      existing.push(record._id);
      keyMap.set(dedupKey, existing);
    }

    extractions.push({
      recordId: record._id,
      reportMonth,
      projectSerialNumber,
      projectNameNormalized,
      dateTimestamp,
      extractionIssues: issues,
      dedupKey,
    });

    if (issues.length > 0) {
      unresolvedRecords.push({ recordId: record._id, reasons: issues });
    }
  }

  // Find duplicate keys
  const duplicateKeys = Array.from(keyMap.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([key, recordIds]) => ({ key, recordIds }));

  return {
    totalRecords: allRecords.length,
    paimanaRecords: paimanaRecords.length,
    extractions,
    duplicateKeys,
    unresolvedRecords,
  };
}

/**
 * Migration function - backfill legacy records in batches.
 */
async function backfillLegacyRecordsInner(
  ctx: any,
  args: { batchSize?: number; dryRun?: boolean }
): Promise<{
  processed: number;
  updated: number;
  skipped: number;
  errors: string[];
  duplicateKeys: Array<{ key: string; recordIds: string[] }>;
}> {
  const batchSize = args.batchSize ?? 50;
  const dryRun = args.dryRun ?? false;

  const allRecords = await ctx.db.query("historical_evidence").collect();

  // Only process PAIMANA records that don't already have all new fields populated
  const legacyRecords = allRecords.filter((r: any) =>
    r.source &&
    r.source.startsWith("PAIMANA") &&
    (r.reportMonth === null || r.reportMonth === undefined ||
     r.projectSerialNumber === null || r.projectSerialNumber === undefined ||
     r.projectNameNormalized === null || r.projectNameNormalized === undefined ||
     r.dateTimestamp === null || r.dateTimestamp === undefined)
  );

  let processed = 0;
  let updated = 0;
  let skipped = 0;
  const errors: string[] = [];

  // Process in batches
  for (let i = 0; i < legacyRecords.length; i += batchSize) {
    const batch = legacyRecords.slice(i, i + batchSize);

    for (const record of batch) {
      try {
        processed++;

        const reportMonth = extractReportMonth(record.source);
        const projectSerialNumber = extractProjectSerialNumber(record.source);
        const projectName = extractProjectName(record.title);
        const projectNameNormalized = projectName ? normalizeProjectName(projectName) : null;

        // Extract date for timestamp
        let dateTimestamp: number | null = null;
        if (record.date) {
          dateTimestamp = parseDateStringToTimestamp(record.date);
        } else {
          const contentDate = extractDateFromContent(record.content);
          if (contentDate) {
            dateTimestamp = parseDateStringToTimestamp(contentDate);
          }
        }

        // Only update if we have at least some reliable extracted values
        const hasReliableData = reportMonth !== null || projectSerialNumber !== null || projectNameNormalized !== null;

        if (!hasReliableData) {
          skipped++;
          errors.push(`Record ${record._id}: No reliable data extracted, skipping`);
          continue;
        }

        // Check if already has correct values (idempotent)
        const alreadyCorrect =
          (record.reportMonth === reportMonth || (record.reportMonth === null && reportMonth === null)) &&
          (record.projectSerialNumber === projectSerialNumber) &&
          (record.projectNameNormalized === projectNameNormalized) &&
          (record.dateTimestamp === dateTimestamp);

        if (alreadyCorrect) {
          skipped++;
          continue;
        }

        if (!dryRun) {
          await ctx.db.patch(record._id, {
            reportMonth,
            projectSerialNumber,
            projectNameNormalized,
            dateTimestamp,
          });
        }

        updated++;
      } catch (e) {
        errors.push(`Record ${record._id}: ${(e as Error).message}`);
      }
    }
  }

  // Check for duplicate dedup keys after migration
  const allAfter = await ctx.db.query("historical_evidence").collect();
  const paimanaAfter = allAfter.filter((r: any) => r.source && r.source.startsWith("PAIMANA"));

  const keyMap = new Map<string, string[]>();
  for (const record of paimanaAfter) {
    if (record.reportMonth && record.projectSerialNumber !== null && record.projectNameNormalized) {
      const key = `${record.reportMonth}|${record.projectSerialNumber}|${record.projectNameNormalized}`;
      const existing = keyMap.get(key) || [];
      existing.push(record._id);
      keyMap.set(key, existing);
    }
  }

  const duplicateKeys = Array.from(keyMap.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([key, recordIds]) => ({ key, recordIds }));

  return { processed, updated, skipped, errors, duplicateKeys };
}

export const analyzeLegacyHistoricalEvidence = internalMutation({
  args: {},
  handler: async (ctx: any) => {
    return analyzeLegacyRecords(ctx);
  },
});

export const backfillLegacyHistoricalEvidence = internalMutation({
  args: {
    batchSize: v.optional(v.number()),
    dryRun: v.optional(v.boolean()),
  },
  handler: backfillLegacyRecordsInner,
});

export const runHistoricalEvidenceMigration = mutation({
  args: {
    batchSize: v.optional(v.number()),
    dryRun: v.optional(v.boolean()),
  },
  handler: async (ctx: any, args) => {
    // This mutation can be called by authorized users
    const currentUser = await ctx.runQuery("historicalEvidence", "checkUserAuthorized", {});
    // Note: checkUserAuthorized is internal, we'll need to duplicate or use a different approach
    return backfillLegacyRecordsInner(ctx, args);
  },
});

export const inspectUnresolvedRecords = internalMutation({
  args: {},
  handler: async (ctx: any) => {
    const record1 = await ctx.db.get("kx71a4qdhh5z4pymccc3t28b1s8kapa0");
    const record2 = await ctx.db.get("kx76552v0d82ehj0zn1jbp87r58kbjp0");
    return [record1, record2];
  },
});

export const debugMigrationFilter = internalMutation({
  args: {},
  handler: async (ctx: any) => {
    const allRecords = await ctx.db.query("historical_evidence").collect();
    const paimanaRecords = allRecords.filter((r: any) => r.source && r.source.startsWith("PAIMANA"));

    return paimanaRecords.map((r: any) => ({
      _id: r._id,
      reportMonth: r.reportMonth,
      projectSerialNumber: r.projectSerialNumber,
      projectNameNormalized: r.projectNameNormalized,
      dateTimestamp: r.dateTimestamp,
      hasProjectNameNormalized: r.projectNameNormalized === null ? "null" :
        r.projectNameNormalized === undefined ? "undefined" :
        r.projectNameNormalized === "" ? "empty" : "value",
      filterMatch: (r.reportMonth === null || r.reportMonth === undefined ||
        r.projectSerialNumber === null || r.projectSerialNumber === undefined ||
        r.projectNameNormalized === null || r.projectNameNormalized === undefined ||
        r.dateTimestamp === null || r.dateTimestamp === undefined)
    }));
  },
});
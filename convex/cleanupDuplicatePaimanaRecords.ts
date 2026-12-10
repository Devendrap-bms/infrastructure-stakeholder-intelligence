import { internalMutation, mutation } from "./_generated/server";
import { v } from "convex/values";

/**
 * Clean up duplicate PAIMANA records after correction.
 * Removes the two shifted records that were incorrectly patched to serials 613/614
 * (they are extraction artifacts; the header records now hold the correct data).
 */
async function cleanupDuplicatePaimanaRecordsInner(
  ctx: any,
  args: { dryRun?: boolean }
): Promise<{
  deleted: number;
  errors: string[];
  details: Array<{ recordId: string; action: string }>;
}> {
  const dryRun = args.dryRun ?? false;
  const errors: string[] = [];
  const details: Array<{ recordId: string; action: string }> = [];

  // These two records were the shifted ones (originally serial 616, 617)
  // that incorrectly got the header projects. They should be deleted.
  // The header records (kx71a4qdhh5z4pymccc3t28b1s8kapa0, kx76552v0d82ehj0zn1jbp87r58kbjp0)
  // now correctly hold serials 613, 614.
  const duplicateRecordIds = [
    "kx71tn8rvaqadxm72yfjpq3kf18kbm0r", // was serial 616, incorrectly patched to 613
    "kx7f5c83yqn3gsn20w2qvhamds8kaj0q", // was serial 617, incorrectly patched to 614
  ];

  let deleted = 0;

  for (const recordId of duplicateRecordIds) {
    try {
      const record = await ctx.db.get(recordId);
      if (!record) {
        details.push({ recordId, action: "not found" });
        continue;
      }

      if (!dryRun) {
        await ctx.db.delete(recordId);
      }
      deleted++;
      details.push({ recordId, action: "deleted" });
    } catch (e) {
      errors.push(`Record ${recordId}: ${(e as Error).message}`);
    }
  }

  return { deleted, errors, details };
}

export const cleanupDuplicatePaimanaRecords = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: cleanupDuplicatePaimanaRecordsInner,
});

export const runCleanupDuplicatePaimanaRecords = mutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx: any, args) => {
    const currentUser = await ctx.runQuery("historicalEvidence", "checkUserAuthorized", {});
    return cleanupDuplicatePaimanaRecordsInner(ctx, args);
  },
});
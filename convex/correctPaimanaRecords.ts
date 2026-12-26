import { internalMutation, mutation } from "./_generated/server";
import { v } from "convex/values";
import { normalizeProjectName, parseDateStringToTimestamp } from "./historicalEvidence";

/**
 * Correction for PAIMANA serials 613-618 based on PDF page 86.
 * - Patches two header records (613, 614) with correct project names
 * - Updates six shifted records (616-621) to correct serial numbers (613-618) and cleans project names
 * - Idempotent: safe to run multiple times
 */
async function correctPaimanaRecordsInner(
  ctx: any,
  args: { dryRun?: boolean }
): Promise<{
  patchedHeaders: number;
  correctedShifted: number;
  errors: string[];
  details: Array<{ recordId: string; action: string; oldSerial: number | null; newSerial: number | null; oldName: string; newName: string }>;
}> {
  const dryRun = args.dryRun ?? false;
  const errors: string[] = [];
  const details: Array<{ recordId: string; action: string; oldSerial: number | null; newSerial: number | null; oldName: string; newName: string }> = [];

  // Correct data from PDF page 86
  const corrections = [
    // Header records to patch
    {
      recordId: "kx71a4qdhh5z4pymccc3t28b1s8kapa0",
      serial: 613,
      projectName: "Construction of new crossing station at Pothnal Village on GIN-RC Newline",
      projectNameNormalized: "construction of new crossing station at pothnal village on gin-rc newline",
      startDate: "06/2024",
      revisedDoc: "03/2027",
      originalCost: 2565.00,
      revisedCost: 49.78,
      agency: "CAOC/SWR SWR mor",
      state: "Karnataka",
    },
    {
      recordId: "kx76552v0d82ehj0zn1jbp87r58kbjp0",
      serial: 614,
      projectName: "Gadag - Wadi 257.26 km",
      projectNameNormalized: "gadag - wadi 257.26 km",
      startDate: "04/2013",
      revisedDoc: "12/2027",
      originalCost: 2842.00,
      revisedCost: 6990.33,
      agency: "CAOC/SWR SWR mor",
      state: "Karnataka",
    },
    // Shifted records to correct (DB serial -> correct serial)
    {
      recordId: "kx71tn8rvaqadxm72yfjpq3kf18kbm0r",
      oldSerial: 616,
      newSerial: 613,
      projectName: "Construction of new crossing station at Pothnal Village on GIN-RC Newline",
      projectNameNormalized: "construction of new crossing station at pothnal village on gin-rc newline",
      startDate: "06/2024",
      revisedDoc: "03/2027",
      originalCost: 2565.00,
      revisedCost: 49.78,
      agency: "CAOC/SWR SWR mor",
      state: "Karnataka",
    },
    {
      recordId: "kx7f5c83yqn3gsn20w2qvhamds8kaj0q",
      oldSerial: 617,
      newSerial: 614,
      projectName: "Gadag - Wadi 257.26 km",
      projectNameNormalized: "gadag - wadi 257.26 km",
      startDate: "04/2013",
      revisedDoc: "12/2027",
      originalCost: 2842.00,
      revisedCost: 6990.33,
      agency: "CAOC/SWR SWR mor",
      state: "Karnataka",
    },
    {
      recordId: "kx7415xp2htnddbxr6f012m22s8kb4qz",
      oldSerial: 618,
      newSerial: 615,
      projectName: "Kadur-Chickmagalur-Sakleshpur 93 km",
      projectNameNormalized: "kadur-chickmagalur-sakleshpur 93 km",
      startDate: "01/2014",
      revisedDoc: "12/2025",
      originalCost: 825.00,
      revisedCost: 944.56,
      agency: "CAOC/SWR SWR mor",
      state: "Karnataka",
    },
    {
      recordId: "kx7bhvfexw6g10nece494hpaq58kay3r",
      oldSerial: 619,
      newSerial: 616,
      projectName: "Hubli-Ankola 167 km",
      projectNameNormalized: "hubli-ankola 167 km",
      startDate: "05/1997",
      revisedDoc: "03/2030",
      originalCost: 5174.00,
      revisedCost: 533.32,
      agency: "CAOC/SWR SWR mor",
      state: "Karnataka",
    },
    {
      recordId: "kx78sy6vkezmr85rhr6ghheqv98kat82",
      oldSerial: 620,
      newSerial: 617,
      projectName: "Bagalkot-Kudachi 142 km",
      projectNameNormalized: "bagalkot-kudachi 142 km",
      startDate: "02/2010",
      revisedDoc: "01/2027",
      originalCost: 1378.00,
      revisedCost: 1710.44,
      agency: "CAOC/SWR SWR mor",
      state: "Karnataka",
    },
    {
      recordId: "kx7ffe62hwy9j5d4qz1fewbh5d8kb1pd",
      oldSerial: 621,
      newSerial: 618,
      projectName: "Tumkur-Chitradurg-Davangere 199.7 km",
      projectNameNormalized: "tumkur-chitradurg-davangere 199.7 km",
      startDate: "03/2011",
      revisedDoc: "12/2027",
      originalCost: 1876.00,
      revisedCost: 1801.01,
      agency: "CAOC/SWR SWR mor",
      state: "Karnataka",
    },
  ];

  let patchedHeaders = 0;
  let correctedShifted = 0;

  for (const c of corrections) {
    try {
      const record = await ctx.db.get(c.recordId);
      if (!record) {
        errors.push(`Record ${c.recordId} not found`);
        continue;
      }

      const dateTimestamp = parseDateStringToTimestamp(c.startDate);
      const reportMonth = "2026-10";

      // Build updated content
      const contentParts = [
        `Project Name: ${c.projectName}`,
        `State: ${c.state}`,
        `Agency: ${c.agency}`,
        `Serial Number: ${c.serial ?? c.newSerial}`,
        `Original Start Date: ${c.startDate}`,
        `Revised Completion Date: ${c.revisedDoc}`,
        `Original Cost (Crore): ${c.originalCost}`,
        `Revised Cost (Crore): ${c.revisedCost}`,
        `Source Text: ${record.content?.split("Source Text: ")[1] || ""}`,
      ];

      const title = c.projectName.slice(0, 200);
      const source = `PAIMANA 2026-10 (page 86, All Ongoing Projects, serial ${c.serial ?? c.newSerial})`;

      const updateData = {
        title,
        source,
        content: contentParts.join("\n"),
        reportMonth,
        projectSerialNumber: c.serial ?? c.newSerial!,
        projectNameNormalized: c.projectNameNormalized,
        dateTimestamp,
        infrastructureTypes: ["railway"], // All are railway projects
        relatedCategories: ["environmental", "social", "technical", "financial", "legal"],
      };

      // Check if already correct (idempotent)
      const alreadyCorrect =
        record.projectSerialNumber === (c.serial ?? c.newSerial) &&
        record.projectNameNormalized === c.projectNameNormalized &&
        record.reportMonth === reportMonth &&
        record.dateTimestamp === dateTimestamp;

      if (alreadyCorrect) {
        details.push({
          recordId: c.recordId,
          action: "skipped (already correct)",
          oldSerial: record.projectSerialNumber,
          newSerial: c.serial ?? c.newSerial!,
          oldName: record.projectNameNormalized || "",
          newName: c.projectNameNormalized,
        });
        continue;
      }

      if (!dryRun) {
        await ctx.db.patch(c.recordId, updateData);
      }

      if (c.serial !== undefined) {
        patchedHeaders++;
        details.push({
          recordId: c.recordId,
          action: "patched header",
          oldSerial: record.projectSerialNumber,
          newSerial: c.serial!,
          oldName: record.projectNameNormalized || "null",
          newName: c.projectNameNormalized,
        });
      } else {
        correctedShifted++;
        details.push({
          recordId: c.recordId,
          action: "corrected shifted",
          oldSerial: record.projectSerialNumber,
          newSerial: c.newSerial!,
          oldName: record.projectNameNormalized || "",
          newName: c.projectNameNormalized,
        });
      }
    } catch (e) {
      errors.push(`Record ${c.recordId}: ${(e as Error).message}`);
    }
  }

  return { patchedHeaders, correctedShifted, errors, details };
}

export const correctPaimanaRecords = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: correctPaimanaRecordsInner,
});

export const runCorrectPaimanaRecords = mutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx: any, args) => {
    const currentUser = await ctx.runQuery("historicalEvidence", "checkUserAuthorized", {});
    return correctPaimanaRecordsInner(ctx, args);
  },
});
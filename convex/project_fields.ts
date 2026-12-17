import { v } from "convex/values";

/** Languages and scripts used by feedback, Q&A and profiles (same codes as the ML service). */
export const languageValidator = v.union(
  v.literal("en"),
  v.literal("te"),
  v.literal("te-Latn"),
  v.literal("kn"),
  v.literal("kn-Latn"),
);

/** The ten concern categories a citizen can pick when submitting feedback. */
export const citizenCategoryValidator = v.union(
  v.literal("environmental"),
  v.literal("land_acquisition"),
  v.literal("traffic_transport"),
  v.literal("public_safety"),
  v.literal("water_drainage"),
  v.literal("noise_pollution"),
  v.literal("employment_livelihood"),
  v.literal("infrastructure_quality"),
  v.literal("community_impact"),
  v.literal("other"),
);

export const documentVisibilityValidator = v.union(
  v.literal("public"),
  v.literal("internal"),
);

/**
 * Optional descriptive project fields added for the product workflow.
 * Every field is optional so existing project records stay valid.
 */
export const projectDetailFields = {
  category: v.optional(v.string()),
  projectType: v.optional(v.string()),
  objectives: v.optional(v.string()),
  estimatedBudget: v.optional(v.number()),
  showBudgetPublicly: v.optional(v.boolean()),
  expectedBenefits: v.optional(v.string()),
  affectedCommunities: v.optional(v.string()),
  stakeholders: v.optional(v.string()),
  state: v.optional(v.string()),
  district: v.optional(v.string()),
  city: v.optional(v.string()),
};
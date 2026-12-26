import { v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { citizenAlias, requireActiveUser, requireRole } from "./access";
import { writeAudit } from "./audit";
import { notifyUser } from "./notifications";
import { citizenCategoryValidator, languageValidator } from "./project_fields";

const MAX_CONTENT_LENGTH = 10000;
const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

// Authenticated citizens submit feedback on Published projects only.
// The submitter is stored internally so the citizen can see their own history;
// officials only ever see a pseudonym (see citizenAlias).
export const submitCitizenFeedback = mutation({
  args: {
    projectId: v.id("projects"),
    content: v.string(),
    language: languageValidator,
    citizenCategory: v.optional(citizenCategoryValidator),
    submissionKey: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    const user = await requireRole(ctx, ["citizen"]);

    const project = await ctx.db.get(args.projectId);
    if (!project || project.publicationStatus !== "published") {
      throw new Error("Feedback can only be submitted for published projects");
    }

    const content = args.content.trim();
    if (content.length === 0)
      throw new Error("Feedback content cannot be empty");
    if (content.length > MAX_CONTENT_LENGTH) {
      throw new Error(`Feedback exceeds ${MAX_CONTENT_LENGTH} characters`);
    }

    if (args.submissionKey) {
      const same = await ctx.db
        .query("citizen_feedback")
        .withIndex("by_submission_key", (q: any) =>
          q.eq("submissionKey", args.submissionKey),
        )
        .first();
      if (same && same.submittedBy === user.authId) {
        return { feedbackId: same._id, duplicate: true };
      }
    }

    const now = Date.now();
    const mine = await ctx.db
      .query("citizen_feedback")
      .withIndex("by_submitter", (q: any) => q.eq("submittedBy", user.authId))
      .order("desc")
      .take(50);
    const repeat = mine.find(
      (f: any) =>
        f.projectId === args.projectId &&
        f.content === content &&
        now - f.submittedAt < DUPLICATE_WINDOW_MS,
    );
    if (repeat) return { feedbackId: repeat._id, duplicate: true };

    const feedbackId = await ctx.db.insert("citizen_feedback", {
      projectId: args.projectId,
      submissionKey: args.submissionKey,
      content,
      language: args.language,
      source: "web",
      submittedBy: user.authId,
      citizenCategory: args.citizenCategory,
      submittedAt: now,
      processingStatus: "pending",
      classificationStatus: "pending",
      entitiesStatus: "pending",
      humanReviewStatus: "pending",
      reviewHistory: [],
      verificationStatus: "unverified",
    });

    await ctx.scheduler.runAfter(
      0,
      internal.citizen_feedback.classifyFeedback,
      {
        feedbackId,
      },
    );

    await notifyUser(ctx, project.ownerId, {
      type: "feedback.new",
      title: "New citizen feedback",
      body: `New feedback was submitted on "${project.name}".`,
      link: `/project-manager/projects/${project._id}`,
    });

    return { feedbackId, duplicate: false };
  },
});

// Aggregate counts only. No feedback text or identity is exposed publicly.
export const getPublicFeedbackSummary = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx: any, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || project.publicationStatus !== "published") return null;
    const all = await ctx.db
      .query("citizen_feedback")
      .withIndex("by_project", (q: any) => q.eq("projectId", args.projectId))
      .collect();
    const byCategory: Record<string, number> = {};
    for (const f of all) {
      const key = f.citizenCategory ?? "uncategorised";
      byCategory[key] = (byCategory[key] ?? 0) + 1;
    }
    return { total: all.length, byCategory };
  },
});

// Officials mark a concern as addressed or closed; the citizen is notified.
export const setFeedbackResolution = mutation({
  args: {
    feedbackId: v.id("citizen_feedback"),
    resolutionStatus: v.union(v.literal("addressed"), v.literal("closed")),
  },
  handler: async (ctx: any, args) => {
    const user = await requireRole(ctx, [
      "admin",
      "department_admin",
      "project_manager",
      "analyst",
    ]);
    const feedback = await ctx.db.get(args.feedbackId);
    if (!feedback) throw new Error("Feedback not found");
    const project = await ctx.db.get(feedback.projectId);
    if (!project) throw new Error("Project not found");

    if (user.role !== "admin") {
      const member = await ctx.db
        .query("project_members")
        .withIndex("project_user", (q: any) =>
          q.eq("projectId", project._id).eq("userId", user.authId),
        )
        .first();
      const sameDept =
        project.departmentId && project.departmentId === user.departmentId;
      if (project.ownerId !== user.authId && !member && !sameDept) {
        throw new Error("Unauthorized: Project access required");
      }
    }

    await ctx.db.patch(args.feedbackId, {
      resolutionStatus: args.resolutionStatus,
    });
    await writeAudit(
      ctx,
      user,
      `feedback.${args.resolutionStatus}`,
      "citizen_feedback",
      args.feedbackId,
      `Feedback marked ${args.resolutionStatus}`,
    );
    if (feedback.submittedBy) {
      await notifyUser(ctx, feedback.submittedBy, {
        type: "feedback.status",
        title: "Your feedback was updated",
        body: `Your feedback on "${project.name}" is now ${args.resolutionStatus}.`,
        link: `/citizen/feedback/${args.feedbackId}`,
      });
    }
    return { success: true };
  },
});

// Administrators only, with a written justification that is audit-logged.
export const revealFeedbackSubmitter = mutation({
  args: {
    feedbackId: v.id("citizen_feedback"),
    justification: v.string(),
  },
  handler: async (ctx: any, args) => {
    const admin = await requireRole(ctx, ["admin"]);
    const justification = args.justification.trim();
    if (justification.length < 15) {
      throw new Error("A justification of at least 15 characters is required");
    }
    const feedback = await ctx.db.get(args.feedbackId);
    if (!feedback) throw new Error("Feedback not found");
    if (!feedback.submittedBy)
      throw new Error("This feedback has no linked submitter");

    const submitter = await ctx.db
      .query("user")
      .withIndex("authId", (q: any) => q.eq("authId", feedback.submittedBy))
      .first();
    await writeAudit(
      ctx,
      admin,
      "feedback.identity_revealed",
      "citizen_feedback",
      args.feedbackId,
      `Identity revealed. Justification: ${justification}`,
    );
    return {
      alias: citizenAlias(feedback.projectId, feedback.submittedBy),
      name: submitter?.name ?? null,
      email: submitter?.email ?? null,
    };
  },
});

export const getMyFeedbackCount = query({
  args: {},
  handler: async (ctx: any) => {
    const user = await requireActiveUser(ctx);
    const rows = await ctx.db
      .query("citizen_feedback")
      .withIndex("by_submitter", (q: any) => q.eq("submittedBy", user.authId))
      .collect();
    return rows.length;
  },
});
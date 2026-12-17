import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  citizenAlias,
  OFFICIAL_ROLES,
  requireActiveUser,
  requireRole,
} from "./access";
import { writeAudit } from "./audit";
import { notifyUser } from "./notifications";

const DAY = 24 * 60 * 60 * 1000;

// Projects an official may see. Mirrors listProjects so numbers match the lists.
async function accessibleProjects(ctx: any, user: any): Promise<any[]> {
  if (user.role === "admin" || user.role === "analyst") {
    return await ctx.db.query("projects").collect();
  }
  if (user.role === "department_admin") {
    if (!user.departmentId) return [];
    return await ctx.db
      .query("projects")
      .withIndex("by_department", (q: any) => q.eq("departmentId", user.departmentId))
      .collect();
  }
  if (user.role === "project_manager") {
    const owned = await ctx.db
      .query("projects")
      .withIndex("by_owner", (q: any) => q.eq("ownerId", user.authId))
      .collect();
    const memberships = await ctx.db
      .query("project_members")
      .withIndex("user_projects", (q: any) => q.eq("userId", user.authId))
      .collect();
    const map = new Map<string, any>(owned.map((p: any) => [p._id, p]));
    for (const m of memberships) {
      if (!map.has(m.projectId)) {
        const p = await ctx.db.get(m.projectId);
        if (p) map.set(p._id, p);
      }
    }
    return [...map.values()];
  }
  return [];
}

function isUnclassified(f: any) {
  return f.classificationStatus !== "completed" || !f.category || f.category === "unclassified";
}

// Numbers behind every official dashboard, limited to the projects the person can see.
export const getOfficialOverview = query({
  args: {},
  handler: async (ctx: any) => {
    const user = await requireRole(ctx, OFFICIAL_ROLES);
    const projects = await accessibleProjects(ctx, user);
    const now = Date.now();

    const byPublication = { draft: 0, planned: 0, published: 0, unpublished: 0 };
    const byLifecycle = { planning: 0, active: 0, completed: 0, cancelled: 0 };
    const feedback = { total: 0, awaitingReview: 0, unclassified: 0, flagged: 0, last7Days: 0 };
    let failedDocuments = 0;
    const attention: { projectId: string; name: string; kind: string; reason: string }[] = [];

    for (const p of projects) {
      byPublication[p.publicationStatus as keyof typeof byPublication] += 1;
      byLifecycle[p.status as keyof typeof byLifecycle] += 1;

      const items = await ctx.db
        .query("citizen_feedback")
        .withIndex("by_project", (q: any) => q.eq("projectId", p._id))
        .collect();
      let projectAwaiting = 0;
      for (const f of items) {
        feedback.total += 1;
        if (f.humanReviewStatus === "pending") {
          feedback.awaitingReview += 1;
          projectAwaiting += 1;
        }
        if (f.humanReviewStatus === "flagged") feedback.flagged += 1;
        if (isUnclassified(f)) feedback.unclassified += 1;
        if (now - f.submittedAt < 7 * DAY) feedback.last7Days += 1;
      }

      const docs = await ctx.db
        .query("documents")
        .withIndex("by_project", (q: any) => q.eq("projectId", p._id))
        .collect();
      const failed = docs.filter((d: any) => d.processingStatus === "failed").length;
      failedDocuments += failed;

      if (p.publicationStatus === "planned") {
        attention.push({ projectId: p._id, name: p.name, kind: "awaiting_publication", reason: "Planned and waiting to be published" });
      }
      if (failed > 0) {
        attention.push({ projectId: p._id, name: p.name, kind: "document_failed", reason: `${failed} document${failed === 1 ? "" : "s"} failed processing` });
      }
      if (p.publicationStatus === "published" && projectAwaiting >= 3) {
        attention.push({ projectId: p._id, name: p.name, kind: "feedback_waiting", reason: `${projectAwaiting} feedback items waiting for review` });
      }
    }

    const names = new Map<string, string>(projects.map((p: any) => [p._id, p.name]));
    const recent = await ctx.db.query("audit_logs").withIndex("by_createdAt").order("desc").take(200);
    const recentActivity = recent
      .filter((a: any) => a.entityType === "project" && names.has(a.entityId))
      .slice(0, 8)
      .map((a: any) => ({
        _id: a._id,
        action: a.action,
        summary: a.summary,
        projectId: a.entityId,
        projectName: names.get(a.entityId),
        createdAt: a.createdAt,
      }));

    return {
      projects: { total: projects.length, ...byPublication },
      lifecycle: byLifecycle,
      feedback,
      failedDocuments,
      attention: attention.slice(0, 8),
      recentActivity,
    };
  },
});

// One queue of feedback across every project the person can see.
export const listFeedbackQueue = query({
  args: {
    filter: v.union(
      v.literal("needs_review"),
      v.literal("unclassified"),
      v.literal("flagged"),
      v.literal("all"),
    ),
    projectId: v.optional(v.id("projects")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx: any, args) => {
    const user = await requireRole(ctx, OFFICIAL_ROLES);
    let projects = await accessibleProjects(ctx, user);
    if (args.projectId) projects = projects.filter((p) => p._id === args.projectId);
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 300);

    const rows: any[] = [];
    for (const p of projects) {
      const items = await ctx.db
        .query("citizen_feedback")
        .withIndex("by_project", (q: any) => q.eq("projectId", p._id))
        .collect();
      for (const f of items) {
        if (args.filter === "needs_review" && f.humanReviewStatus !== "pending") continue;
        if (args.filter === "flagged" && f.humanReviewStatus !== "flagged") continue;
        if (args.filter === "unclassified" && !isUnclassified(f)) continue;
        rows.push({
          _id: f._id,
          projectId: p._id,
          projectName: p.name,
          snippet: f.content.length > 240 ? `${f.content.slice(0, 240)}…` : f.content,
          language: f.language,
          submittedAt: f.submittedAt,
          category: f.category ?? null,
          confidence: f.confidence ?? null,
          classificationStatus: f.classificationStatus,
          humanReviewStatus: f.humanReviewStatus,
          resolutionStatus: f.resolutionStatus ?? null,
          citizenCategory: f.citizenCategory ?? null,
          citizenAlias: citizenAlias(p._id, f.submittedBy),
        });
      }
    }
    rows.sort((a, b) => b.submittedAt - a.submittedAt);
    return rows.slice(0, limit);
  },
});

// Which method produced a classification. Keyword rules are never shown as a trained model.
export const getFeedbackClassification = query({
  args: { feedbackId: v.id("citizen_feedback") },
  handler: async (ctx: any, args) => {
    const user = await requireRole(ctx, OFFICIAL_ROLES);
    const feedback = await ctx.db.get(args.feedbackId);
    if (!feedback) return null;
    const projects = await accessibleProjects(ctx, user);
    if (!projects.some((p) => p._id === feedback.projectId)) {
      throw new Error("Unauthorized: Project access required");
    }
    const result = await ctx.db
      .query("ml_classification_results")
      .withIndex("by_feedback_id", (q: any) => q.eq("feedbackId", args.feedbackId))
      .first();
    if (!result) return null;
    return { method: result.method, isModelReady: result.isModelReady, recordedAt: result.recordedAt };
  },
});

// Officials of one department, for assignments. Department admins only see their own.
export const listDepartmentOfficials = query({
  args: { departmentId: v.optional(v.id("departments")) },
  handler: async (ctx: any, args) => {
    const user = await requireRole(ctx, ["admin", "department_admin"]);
    const departmentId = user.role === "admin" ? args.departmentId : user.departmentId;
    if (!departmentId) return [];
    const users = await ctx.db.query("user").collect();
    return users
      .filter(
        (u: any) =>
          u.departmentId === departmentId &&
          ["project_manager", "analyst", "department_admin"].includes(u.role),
      )
      .map((u: any) => ({
        _id: u._id,
        authId: u.authId,
        name: u.name,
        email: u.email,
        role: u.role,
        verificationStatus: u.verificationStatus,
        isBlocked: u.isBlocked,
      }));
  },
});

// A department admin (or admin) hands a project to another project manager of the same department.
export const assignProjectManager = mutation({
  args: { projectId: v.id("projects"), userId: v.id("user") },
  handler: async (ctx: any, args) => {
    const actor = await requireRole(ctx, ["admin", "department_admin"]);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    if (actor.role === "department_admin") {
      if (!actor.departmentId || project.departmentId !== actor.departmentId) {
        throw new Error("Unauthorized: Department scope required");
      }
    }
    const target = await ctx.db.get(args.userId);
    if (!target || target.role !== "project_manager") {
      throw new Error("The new manager must have the project manager role");
    }
    if (target.isBlocked || !target.registrationCompleted) {
      throw new Error("This account cannot manage projects right now");
    }
    if (project.departmentId && target.departmentId !== project.departmentId) {
      throw new Error("The new manager must belong to the project's department");
    }
    if (project.ownerId === target.authId) return { success: true, unchanged: true };

    const previousOwner = project.ownerId;
    await ctx.db.patch(args.projectId, { ownerId: target.authId, updatedAt: Date.now() });

    const members = await ctx.db
      .query("project_members")
      .withIndex("project_user", (q: any) => q.eq("projectId", args.projectId))
      .collect();
    const mine = members.find((m: any) => m.userId === target.authId);
    if (mine) await ctx.db.patch(mine._id, { role: "owner" });
    else {
      await ctx.db.insert("project_members", {
        projectId: args.projectId,
        userId: target.authId,
        role: "owner",
        joinedAt: Date.now(),
      } as never);
    }
    const before = members.find((m: any) => m.userId === previousOwner);
    if (before) await ctx.db.patch(before._id, { role: "editor" });

    await writeAudit(ctx, actor, "project.manager_assigned", "project", args.projectId, `Project manager changed to ${target.name}`);
    await notifyUser(ctx, target.authId, {
      type: "project.assigned",
      title: "You were assigned a project",
      body: `You are now the project manager of "${project.name}".`,
      link: `/project-manager/projects/${args.projectId}`,
    });
    return { success: true, unchanged: false };
  },
});

// Administrators confirm (or withdraw confirmation of) an official's identity.
export const setVerificationStatus = mutation({
  args: {
    userId: v.id("user"),
    status: v.union(v.literal("verified"), v.literal("unverified")),
  },
  handler: async (ctx: any, args) => {
    const admin = await requireRole(ctx, ["admin"]);
    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("User not found");
    if (target.role === "citizen") throw new Error("Only officials are verified");
    await ctx.db.patch(args.userId, { verificationStatus: args.status });
    await writeAudit(ctx, admin, `user.${args.status}`, "user", args.userId, `Official marked ${args.status}`);
    await notifyUser(ctx, target.authId, {
      type: "account.verification",
      title: args.status === "verified" ? "Your account was verified" : "Your verification was withdrawn",
      body:
        args.status === "verified"
          ? "An administrator has verified your official account."
          : "An administrator withdrew the verification of your account.",
      link: "/profile",
    });
    return { success: true };
  },
});

// Administrators: platform-wide numbers and the verification queue.
export const getPlatformSummary = query({
  args: {},
  handler: async (ctx: any) => {
    await requireRole(ctx, ["admin"]);
    const users = await ctx.db.query("user").collect();
    const byRole: Record<string, number> = {};
    for (const u of users) byRole[u.role] = (byRole[u.role] ?? 0) + 1;
    const pendingVerification = users
      .filter((u: any) => u.role !== "citizen" && u.verificationStatus !== "verified")
      .slice(0, 10)
      .map((u: any) => ({ _id: u._id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt }));

    const projects = await ctx.db.query("projects").collect();
    const byPublication = { draft: 0, planned: 0, published: 0, unpublished: 0 };
    for (const p of projects) byPublication[p.publicationStatus as keyof typeof byPublication] += 1;

    const feedback = await ctx.db.query("citizen_feedback").collect();
    const departments = await ctx.db.query("departments").collect();
    const pendingResets = await ctx.db
      .query("password_reset_requests")
      .withIndex("by_status", (q: any) => q.eq("status", "pending"))
      .collect();

    const pendingRoleRequests = users
      .filter((u: any) => u.requestedRole)
      .map((u: any) => ({ _id: u._id, name: u.name, email: u.email, requestedRole: u.requestedRole }));

    return {
      users: { total: users.length, byRole, blocked: users.filter((u: any) => u.isBlocked).length },
      pendingVerification,
      pendingRoleRequests,
      projects: { total: projects.length, ...byPublication },
      feedback: {
        total: feedback.length,
        awaitingReview: feedback.filter((f: any) => f.humanReviewStatus === "pending").length,
      },
      departments: departments.length,
      pendingPasswordResets: pendingResets.filter((r: any) => r.expiresAt > Date.now()).length,
    };
  },
});


// Administrators approve or reject a request for official access.
export const resolveRoleRequest = mutation({
  args: {
    userId: v.id("user"),
    decision: v.union(v.literal("approve"), v.literal("reject")),
    departmentId: v.optional(v.id("departments")),
  },
  handler: async (ctx: any, args) => {
    const admin = await requireRole(ctx, ["admin"]);
    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("User not found");
    const requested = target.requestedRole;
    if (!requested) throw new Error("This person has no pending request");

    if (args.decision === "approve") {
      await ctx.db.patch(args.userId, {
        role: requested,
        requestedRole: undefined,
        requestedRoleAt: undefined,
        ...(args.departmentId ? { departmentId: args.departmentId } : {}),
      });
      await writeAudit(ctx, admin, "user.role_request_approved", "user", args.userId, `Approved ${requested} access`);
      await notifyUser(ctx, target.authId, {
        type: "access.approved",
        title: "Your access request was approved",
        body: `You now have the ${requested.replace("_", " ")} role. Log in again to see your pages.`,
        link: "/profile",
      });
    } else {
      await ctx.db.patch(args.userId, { requestedRole: undefined, requestedRoleAt: undefined });
      await writeAudit(ctx, admin, "user.role_request_rejected", "user", args.userId, `Rejected ${requested} access`);
      await notifyUser(ctx, target.authId, {
        type: "access.rejected",
        title: "Your access request was not approved",
        body: "An administrator did not approve the role you asked for. You can keep using the platform as a citizen.",
        link: "/profile",
      });
    }
    return { success: true };
  },
});
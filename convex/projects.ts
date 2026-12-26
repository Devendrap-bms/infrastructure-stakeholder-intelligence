import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, query } from "./_generated/server";
import { writeAudit } from "./audit";
import { authComponent } from "./auth";
import { projectDetailFields } from "./project_fields";

// Internal mutation to create a project for E2E testing purposes
// This bypasses the authentication check and takes ownerId as a parameter
export const createProjectInternal = internalMutation({
  args: {
    name: v.string(),
    description: v.string(),
    location: v.object({
      lat: v.number(),
      lng: v.number(),
      address: v.optional(v.string()),
    }),
    startDate: v.number(),
    ownerId: v.string(), // The authId of the user creating the project
    expectedEndDate: v.union(v.null(), v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();

    const projectId = await ctx.db.insert("projects", {
      name: args.name,
      description: args.description,
      location: args.location,
      startDate: args.startDate,
      expectedEndDate: args.expectedEndDate,
      status: "planning",
      publicationStatus: "draft",
      createdAt: now,
      updatedAt: now,
      ownerId: args.ownerId,
    });

    // Add self as owner member
    await ctx.db.insert("project_members", {
      projectId,
      userId: args.ownerId,
      role: "owner",
      joinedAt: now,
    });

    return projectId;
  },
});

// Helper type for application user
type AppUser = {
  authId: string;
  name: string;
  email: string;
  role: "admin" | "department_admin" | "project_manager" | "analyst" | "citizen";
  verificationStatus: "unverified" | "verified";
  isBlocked: boolean;
  registrationCompleted: boolean;
  createdAt: number;
  departmentId?: Id<"departments">;
};

// Get current application user from Better Auth
// Uses authComponent.safeGetAuthUser() to validate session and get authId,
// then maps to application user via authId index
async function getCurrentAppUser(ctx: unknown): Promise<AppUser | null> {
  const db = (ctx as any).db;

  // Get the Better Auth user (validates session expiration)
  const betterAuthUser = await authComponent.safeGetAuthUser(ctx as any);
  if (!betterAuthUser) return null;

  // Map to application user via authId index
  // betterAuthUser._id is the Better Auth user's internal ID
  // which equals user.authId in our app schema
  const user = await db
    .query("user")
    .withIndex("authId", (q: { eq: (key: string, value: string) => unknown }) =>
      q.eq("authId", betterAuthUser._id as string),
    )
    .first();

  return user ?? null;
}

// Helper to check if user is authenticated, not blocked, and registered
async function checkUserAuthorized(ctx: unknown): Promise<AppUser> {
  const user = await getCurrentAppUser(ctx);
  if (!user) throw new Error("Not authenticated");
  if (user.isBlocked) throw new Error("Account is blocked");
  if (!user.registrationCompleted) throw new Error("Account not registered");
  return user;
}

async function isDepartmentAdminFor(
  ctx: any,
  user: AppUser,
  departmentId: Id<"departments"> | undefined,
): Promise<boolean> {
  if (
    user.role !== "department_admin" ||
    !departmentId ||
    user.departmentId !== departmentId
  ) {
    return false;
  }

  const membership = await ctx.db
    .query("department_members")
    .withIndex("by_department_user", (q: any) =>
      q.eq("departmentId", departmentId).eq("userId", user.authId),
    )
    .first();
  return membership?.role === "admin";
}

async function hasDepartmentScope(
  ctx: any,
  user: AppUser,
  departmentId: Id<"departments"> | undefined,
) {
  if (!departmentId) return true;
  if (user.departmentId === departmentId) return true;
  const membership = await ctx.db
    .query("department_members")
    .withIndex("by_department_user", (q: any) =>
      q.eq("departmentId", departmentId).eq("userId", user.authId),
    )
    .first();
  return Boolean(membership);
}

async function isProjectMember(ctx: any, projectId: string, userId: string) {
  return await ctx.db
    .query("project_members")
    .withIndex("project_user", (q: any) =>
      q.eq("projectId", projectId).eq("userId", userId),
    )
    .first();
}

async function canReadProject(ctx: any, user: AppUser, project: any) {
  if (user.role === "admin" || user.role === "analyst") return true;
  if (user.role === "citizen") {
    return project.publicationStatus === "published";
  }
  if (user.role === "department_admin") {
    return await isDepartmentAdminFor(ctx, user, project.departmentId);
  }
  if (!(await hasDepartmentScope(ctx, user, project.departmentId))) return false;
  return project.ownerId === user.authId ||
    Boolean(await isProjectMember(ctx, project._id, user.authId));
}

async function canManageProject(ctx: any, user: AppUser, project: any) {
  if (user.role === "admin") return true;
  return user.role === "project_manager" && project.ownerId === user.authId;
}

// ---- Project detail fields (optional, added for the product workflow) ----
const DETAIL_KEYS = [
  "category",
  "projectType",
  "objectives",
  "estimatedBudget",
  "showBudgetPublicly",
  "expectedBenefits",
  "affectedCommunities",
  "stakeholders",
  "state",
  "district",
  "city",
] as const;

function pickDetails(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of DETAIL_KEYS) {
    const value = args[key];
    if (value === undefined) continue;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.length > 5000) throw new Error(`${key} is too long`);
      out[key] = trimmed;
    } else if (typeof value === "number") {
      if (!Number.isFinite(value) || value < 0) {
        throw new Error(`${key} must be a non-negative number`);
      }
      out[key] = value;
    } else {
      out[key] = value;
    }
  }
  return out;
}

// What a project needs before citizens can see it.
function missingForPublication(project: any): string[] {
  const missing: string[] = [];
  if (!project.name || project.name.trim().length < 3)
    missing.push("project name");
  if (!project.description || project.description.trim().length < 20) {
    missing.push("description (at least 20 characters)");
  }
  if (!project.category) missing.push("category");
  if (!project.state) missing.push("state");
  if (!project.district) missing.push("district");
  if (!project.startDate) missing.push("start date");
  return missing;
}

function assertPublishable(project: any) {
  const missing = missingForPublication(project);
  if (missing.length > 0) {
    throw new Error(`Cannot publish: missing ${missing.join(", ")}`);
  }
}

async function assertCanChangePublication(ctx: any, user: any, project: any) {
  if (
    user.role !== "admin" &&
    user.role !== "project_manager" &&
    user.role !== "department_admin"
  ) {
    throw new Error("Unauthorized: Project manager access required");
  }
  if (
    user.role === "department_admin" &&
    !(await isDepartmentAdminFor(ctx, user, project.departmentId))
  ) {
    throw new Error("Unauthorized: Department scope required");
  }
  if (
    user.role !== "admin" &&
    user.role !== "department_admin" &&
    project.ownerId !== user.authId
  ) {
    throw new Error("Unauthorized: Project owner access required");
  }
}

async function publicProjectView(ctx: any, p: any) {
  const department = p.departmentId ? await ctx.db.get(p.departmentId) : null;
  return {
    _id: p._id,
    name: p.name,
    description: p.description,
    location: p.location,
    startDate: p.startDate,
    expectedEndDate: p.expectedEndDate,
    status: p.status,
    publicationStatus: p.publicationStatus,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    publishedAt: p.publishedAt ?? null,
    category: p.category ?? null,
    projectType: p.projectType ?? null,
    objectives: p.objectives ?? null,
    expectedBenefits: p.expectedBenefits ?? null,
    affectedCommunities: p.affectedCommunities ?? null,
    state: p.state ?? null,
    district: p.district ?? null,
    city: p.city ?? null,
    departmentName: department?.name ?? null,
    // Budget is shown only when officials have approved public display
    estimatedBudget: p.showBudgetPublicly ? (p.estimatedBudget ?? null) : null,
  };
}

function publicProjectFields(project: any) {
  return {
    _id: project._id,
    name: project.name,
    description: project.description,
    location: project.location,
    startDate: project.startDate,
    expectedEndDate: project.expectedEndDate,
    status: project.status,
    publicationStatus: project.publicationStatus,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

// List projects owned by current user
export const listOwnedProjects = query({
  handler: async (ctx) => {
    const user = await checkUserAuthorized(ctx);

    if (user.role === "citizen" || user.role === "analyst") return [];
    if (
      user.role === "department_admin" &&
      !(await isDepartmentAdminFor(ctx, user, user.departmentId))
    ) {
      return [];
    }

    const projects = await ctx.db
      .query("projects")
      .withIndex("by_owner", (q) => q.eq("ownerId", user.authId))
      .collect();
    const permittedProjects = [];
    for (const project of projects) {
      if (
        user.role === "department_admin" &&
        project.departmentId !== user.departmentId
      ) {
        continue;
      }
      if (await hasDepartmentScope(ctx, user, project.departmentId)) {
        permittedProjects.push(project);
      }
    }
    return permittedProjects;
  },
});

// List all projects user has access to (owned or member)
export const listProjects = query({
  handler: async (ctx) => {
    const user = await checkUserAuthorized(ctx);

    if (user.role === "citizen") {
      const published = await ctx.db
        .query("projects")
        .withIndex("by_publicationStatus", (q) =>
          q.eq("publicationStatus", "published"),
        )
        .collect();
      return published.map(publicProjectFields);
    }

    if (user.role === "admin" || user.role === "analyst") {
      return await ctx.db.query("projects").collect();
    }

    if (user.role === "department_admin") {
      if (!(await isDepartmentAdminFor(ctx, user, user.departmentId))) return [];
      return await ctx.db
        .query("projects")
        .withIndex("by_department", (q) =>
          q.eq("departmentId", user.departmentId),
        )
        .collect();
    }

    // Get owned projects
    const owned = await ctx.db
      .query("projects")
      .withIndex("by_owner", (q) => q.eq("ownerId", user.authId))
      .collect();

    // Get projects where user is a member
    const memberships = await ctx.db
      .query("project_members")
      .withIndex("user_projects", (q) => q.eq("userId", user.authId))
      .collect();

    const memberProjectIds = memberships.map((m) => m.projectId);

    // Get all projects and filter by member IDs
    const allProjects = await ctx.db.query("projects").collect();
    const memberProjects = allProjects.filter((p) =>
      memberProjectIds.includes(p._id),
    );

    // Combine owned and member projects
    const projectMap = new Map();
    for (const p of owned) projectMap.set(p._id, p);
    for (const p of memberProjects) projectMap.set(p._id, p);

    const permittedProjects = [];
    for (const project of projectMap.values()) {
      if (await hasDepartmentScope(ctx, user, project.departmentId)) {
        permittedProjects.push(project);
      }
    }
    return permittedProjects;
  },
});

// Get project details (with membership check)
export const getProject = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    if (user.role === "citizen") {
      return project.publicationStatus === "published"
        ? publicProjectFields(project)
        : null;
    }

    if (!(await canReadProject(ctx, user, project))) return null;

    if (
      user.role === "admin" ||
      user.role === "analyst" ||
      user.role === "department_admin"
    ) {
      return {
        ...project,
        isMember: false,
        isOwner: false,
        memberRole: null,
      };
    }

    if (project.ownerId === user.authId) {
      return {
        ...project,
        isMember: true,
        isOwner: true,
        memberRole: "owner" as const,
      };
    }

    const membership = await isProjectMember(ctx, args.projectId, user.authId);

    if (membership) {
      return {
        ...project,
        isMember: true,
        isOwner: false,
        memberRole: membership.role,
      };
    }

    // Not a member - return null
    return null;
  },
});

// Create a new project
export const createProject = mutation({
  args: {
    name: v.string(),
    description: v.string(),
    location: v.object({
      lat: v.number(),
      lng: v.number(),
      address: v.optional(v.string()),
    }),
    startDate: v.number(),
    expectedEndDate: v.union(v.null(), v.number()),
    ...projectDetailFields,
  },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);
    if (
      user.role !== "admin" &&
      user.role !== "project_manager" &&
      user.role !== "department_admin"
    ) {
      throw new Error("Unauthorized: Project manager access required");
    }

    const now = Date.now();

    const projectId = await ctx.db.insert("projects", {
      name: args.name,
      description: args.description,
      location: args.location,
      startDate: args.startDate,
      expectedEndDate: args.expectedEndDate,
      status: "planning",
      publicationStatus: "draft",
      createdAt: now,
      updatedAt: now,
      ownerId: user.authId,
      ...pickDetails(args),
    });

    // Add self as owner member
    await ctx.db.insert("project_members", {
      projectId,
      userId: user.authId,
      role: "owner",
      joinedAt: now,
    });

    await ctx.scheduler.runAfter(
      0,
      internal.graph.autoLinkHistoricalEvidenceToProjects,
      { projectId },
    );

    return projectId;
  },
});

// Update project
export const updateProject = mutation({
  args: {
    projectId: v.id("projects"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    location: v.optional(
      v.object({
        lat: v.number(),
        lng: v.number(),
        address: v.optional(v.string()),
      }),
    ),
    startDate: v.optional(v.number()),
    expectedEndDate: v.union(v.null(), v.number()),
    status: v.optional(
      v.union(
        v.literal("planning"),
        v.literal("active"),
        v.literal("completed"),
        v.literal("cancelled"),
      ),
    ),
    ...projectDetailFields,
  },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    if (!(await canManageProject(ctx, user, project))) {
      throw new Error("Unauthorized: Project management access required");
    }

    const updates: Record<string, unknown> = {};
    if (args.name !== undefined) updates.name = args.name;
    if (args.description !== undefined) updates.description = args.description;
    if (args.location !== undefined) updates.location = args.location;
    if (args.startDate !== undefined) updates.startDate = args.startDate;
    if (args.expectedEndDate !== undefined)
      updates.expectedEndDate = args.expectedEndDate;
    if (args.status !== undefined) updates.status = args.status;
    Object.assign(updates, pickDetails(args));

    // A published project must stay complete: edits cannot silently remove
    // required information that citizens can already see.
    if (project.publicationStatus === "published") {
      assertPublishable({ ...project, ...updates });
    }

    updates.updatedAt = Date.now();

    await ctx.db.patch(args.projectId, updates);
    await writeAudit(
      ctx,
      user,
      "project.updated",
      "project",
      args.projectId,
      `Updated: ${
        Object.keys(updates)
          .filter((k) => k !== "updatedAt")
          .join(", ") || "no fields"
      }`,
    );

    return args.projectId;
  },
});

// Delete project (only owner, with safety checks)
export const deleteProject = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    if (!(await canManageProject(ctx, user, project))) {
      throw new Error("Unauthorized: Project management access required");
    }

    // Delete all project members first
    const members = await ctx.db
      .query("project_members")
      .withIndex("project_user", (q) => q.eq("projectId", args.projectId))
      .collect();

    for (const member of members) {
      await ctx.db.delete(member._id);
    }

    // Delete the project
    await ctx.db.delete(args.projectId);

    return { success: true };
  },
});

// Add project member
export const addProjectMember = mutation({
  args: {
    projectId: v.id("projects"),
    userId: v.string(),
    role: v.union(v.literal("editor"), v.literal("viewer")),
  },
  handler: async (ctx, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (currentUser.role !== "admin" && currentUser.role !== "project_manager") {
      throw new Error("Unauthorized: Project manager access required");
    }

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    // Only owner can add members
    if (
      currentUser.role !== "admin" &&
      project.ownerId !== currentUser.authId
    ) {
      throw new Error("Unauthorized: Project owner access required");
    }

    // Verify target user exists and is fully registered
    const targetUser = await ctx.db
      .query("user")
      .withIndex("authId", (q) => q.eq("authId", args.userId))
      .first();

    if (!targetUser) throw new Error("User not found");
    if (!targetUser.registrationCompleted)
      throw new Error("User not registered");
    if (targetUser.isBlocked) throw new Error("User account is blocked");

    // Check if already a member
    const existing = await ctx.db
      .query("project_members")
      .withIndex("project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", args.userId),
      )
      .first();

    if (existing) {
      throw new Error("User is already a project member");
    }

    await ctx.db.insert("project_members", {
      projectId: args.projectId,
      userId: args.userId,
      role: args.role,
      joinedAt: Date.now(),
    });

    return { success: true };
  },
});

// List project members
export const listProjectMembers = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);
    if (user.role === "citizen") {
      throw new Error("Unauthorized: Internal project membership is restricted");
    }

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    // Only members can see member list
    if (project.ownerId !== user.authId) {
      const membership = await ctx.db
        .query("project_members")
        .withIndex("project_user", (q) =>
          q.eq("projectId", args.projectId).eq("userId", user.authId),
        )
        .first();

      if (!membership) {
        throw new Error("Unauthorized: Project member access required");
      }
    }

    const members = await ctx.db
      .query("project_members")
      .withIndex("project_user", (q) => q.eq("projectId", args.projectId))
      .collect();

    const memberDetails = await Promise.all(
      members.map(async (member) => {
        const memberUser = await ctx.db
          .query("user")
          .withIndex("authId", (q) => q.eq("authId", member.userId))
          .first();

        return {
          userId: member.userId,
          name: memberUser?.name ?? "Unknown",
          email: memberUser?.email ?? "",
          role: member.role,
          joinedAt: member.joinedAt,
        };
      }),
    );

    return memberDetails;
  },
});

// Update project member role
export const updateProjectMemberRole = mutation({
  args: {
    projectId: v.id("projects"),
    userId: v.string(),
    role: v.union(v.literal("editor"), v.literal("viewer")),
  },
  handler: async (ctx, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (currentUser.role !== "admin" && currentUser.role !== "project_manager") {
      throw new Error("Unauthorized: Project manager access required");
    }

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    // Only owner can update member roles
    if (
      currentUser.role !== "admin" &&
      project.ownerId !== currentUser.authId
    ) {
      throw new Error("Unauthorized: Project owner access required");
    }

    const member = await ctx.db
      .query("project_members")
      .withIndex("project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", args.userId),
      )
      .first();

    if (!member) {
      throw new Error("User is not a project member");
    }

    await ctx.db.patch(member._id, { role: args.role });

    return { success: true };
  },
});

// Remove project member
export const removeProjectMember = mutation({
  args: {
    projectId: v.id("projects"),
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (currentUser.role !== "admin" && currentUser.role !== "project_manager") {
      throw new Error("Unauthorized: Project manager access required");
    }

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    // Only owner can remove members
    if (
      currentUser.role !== "admin" &&
      project.ownerId !== currentUser.authId
    ) {
      throw new Error("Unauthorized: Project owner access required");
    }

    // Can't remove yourself (owner must transfer ownership or delete project first)
    if (args.userId === project.ownerId) {
      throw new Error(
        "Cannot remove project owner. Transfer ownership or delete project first.",
      );
    }

    const member = await ctx.db
      .query("project_members")
      .withIndex("project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", args.userId),
      )
      .first();

    if (!member) {
      throw new Error("User is not a project member");
    }

    await ctx.db.delete(member._id);

    return { success: true };
  },
});

// List published projects (public access - no auth required)
// Citizens can browse published projects without login per spec §7.1
export const listPublishedProjects = query({
  handler: async (ctx) => {
    const publishedProjects = await ctx.db
      .query("projects")
      .withIndex("by_publicationStatus", (q) => q.eq("publicationStatus", "published"))
      .collect();
    return await Promise.all(
      publishedProjects.map((p) => publicProjectView(ctx, p)),
    );
  },
});

// Get a single published project by ID (public access - no auth required)
export const getPublishedProject = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) return null;
    if (project.publicationStatus !== "published") return null;
    return await publicProjectView(ctx, project);
  },
});

// Publish a project (owner only) - authorized publication action per spec §14
export const publishProject = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    await assertCanChangePublication(ctx, user, project);

    // Draft, Planned or previously unpublished projects can be published
    if (project.publicationStatus === "published") {
      throw new Error("Project is already published");
    }
    assertPublishable(project);

    const now = Date.now();
    await ctx.db.patch(args.projectId, {
      publicationStatus: "published",
      publishedAt: now,
      updatedAt: now,
    });
    await writeAudit(
      ctx,
      user,
      "project.published",
      "project",
      args.projectId,
      "Project published",
    );

    return { success: true };
  },
});

// Move a project to Planned: private, awaiting publication
export const setProjectPlanned = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    await assertCanChangePublication(ctx, user, project);
    if (
      project.publicationStatus !== "draft" &&
      project.publicationStatus !== "unpublished"
    ) {
      throw new Error(
        "Only draft or unpublished projects can be set to planned",
      );
    }
    await ctx.db.patch(args.projectId, {
      publicationStatus: "planned",
      updatedAt: Date.now(),
    });
    await writeAudit(
      ctx,
      user,
      "project.planned",
      "project",
      args.projectId,
      "Project set to planned",
    );
    return { success: true };
  },
});

// Return a planned or unpublished project to editable draft
export const returnProjectToDraft = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    await assertCanChangePublication(ctx, user, project);
    if (
      project.publicationStatus !== "planned" &&
      project.publicationStatus !== "unpublished"
    ) {
      throw new Error(
        "Only planned or unpublished projects can return to draft",
      );
    }
    await ctx.db.patch(args.projectId, {
      publicationStatus: "draft",
      updatedAt: Date.now(),
    });
    await writeAudit(
      ctx,
      user,
      "project.draft",
      "project",
      args.projectId,
      "Project returned to draft",
    );
    return { success: true };
  },
});

// What is still missing before a project can be published
export const getPublishReadiness = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    await assertCanChangePublication(ctx, user, project);
    const missing = missingForPublication(project);
    return { ready: missing.length === 0, missing };
  },
});

// Change history for one project (from the audit trail)
export const getProjectActivity = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    await assertCanChangePublication(ctx, user, project).catch(async () => {
      if (user.role !== "analyst")
        throw new Error("Unauthorized: Project access required");
    });
    return await ctx.db
      .query("audit_logs")
      .withIndex("by_entity", (q) =>
        q.eq("entityType", "project").eq("entityId", args.projectId),
      )
      .order("desc")
      .take(100);
  },
});

// Unpublish a project (owner only)
export const unpublishProject = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await checkUserAuthorized(ctx);
    if (
      user.role !== "admin" &&
      user.role !== "project_manager" &&
      user.role !== "department_admin"
    ) {
      throw new Error("Unauthorized: Project manager access required");
    }

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");
    if (
      user.role === "department_admin" &&
      !(await isDepartmentAdminFor(ctx, user, project.departmentId))
    ) {
      throw new Error("Unauthorized: Department scope required");
    }
    if (
      user.role !== "admin" &&
      user.role !== "department_admin" &&
      project.ownerId !== user.authId
    ) {
      throw new Error("Unauthorized: Project owner access required");
    }
    if (project.publicationStatus !== "published") {
      throw new Error("Only published projects can be unpublished");
    }

    await ctx.db.patch(args.projectId, {
      publicationStatus: "unpublished",
      updatedAt: Date.now(),
    });
    await writeAudit(
      ctx,
      user,
      "project.unpublished",
      "project",
      args.projectId,
      "Project unpublished",
    );

    return { success: true };
  },
});

// Assign a project to a department (department_admin or project owner)
export const assignProjectToDepartment = mutation({
  args: {
    projectId: v.id("projects"),
    departmentId: v.id("departments"),
  },
  handler: async (ctx, args) => {
    const currentUser = await checkUserAuthorized(ctx);
    if (
      currentUser.role !== "admin" &&
      currentUser.role !== "project_manager" &&
      currentUser.role !== "department_admin"
    ) {
      throw new Error("Unauthorized: Project management access required");
    }

    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    if (
      currentUser.role === "project_manager" &&
      project.ownerId !== currentUser.authId
    ) {
      throw new Error("Unauthorized: Project access required");
    }

    const department = await ctx.db.get(args.departmentId);
    if (!department) throw new Error("Department not found");

    if (
      currentUser.role === "department_admin" &&
      (!(await isDepartmentAdminFor(ctx, currentUser, args.departmentId)) ||
        (project.departmentId !== undefined &&
          project.departmentId !== args.departmentId))
    ) {
      throw new Error("Unauthorized: Department scope required");
    }
    if (
      currentUser.role === "project_manager" &&
      (!(await hasDepartmentScope(ctx, currentUser, args.departmentId)) ||
        (project.departmentId !== undefined &&
          project.departmentId !== args.departmentId))
    ) {
      throw new Error("Unauthorized: Project cannot be moved across departments");
    }

    await ctx.db.patch(args.projectId, {
      departmentId: args.departmentId,
      updatedAt: Date.now(),
    });

    return { success: true };
  },
});
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { authComponent } from "./auth";

// Helper to ensure admin access
async function checkAdmin(ctx: any) {
  const betterAuthUser = await authComponent.safeGetAuthUser(ctx);
  if (!betterAuthUser) throw new Error("Not authenticated");

  const user = await ctx.db
    .query("user")
    .withIndex("authId", (q: any) => q.eq("authId", betterAuthUser._id as string))
    .first();

  if (
    !user ||
    user.role !== "admin" ||
    user.isBlocked ||
    !user.registrationCompleted
  ) {
    throw new Error("Unauthorized: Admin access required");
  }
  return user;
}

// Helper to check department admin access
async function checkDepartmentAdmin(ctx: any, departmentId: string) {
  const betterAuthUser = await authComponent.safeGetAuthUser(ctx);
  if (!betterAuthUser) throw new Error("Not authenticated");

  const user = await ctx.db
    .query("user")
    .withIndex("authId", (q: any) => q.eq("authId", betterAuthUser._id as string))
    .first();

  if (!user || user.isBlocked || !user.registrationCompleted) {
    throw new Error("Account issues");
  }

  // Admins can access all departments
  if (user.role === "admin") return user;

  if (user.role !== "department_admin" || user.departmentId !== departmentId) {
    throw new Error("Unauthorized: Department admin access required");
  }

  const membership = await ctx.db
    .query("department_members")
    .withIndex("by_department_user", (q: any) =>
      q.eq("departmentId", departmentId).eq("userId", user.authId),
    )
    .first();

  if (!membership || membership.role !== "admin") {
    throw new Error("Unauthorized: Department admin access required");
  }

  return user;
}

export const createDepartment = mutation({
  args: {
    name: v.string(),
    description: v.string(),
    code: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await checkAdmin(ctx);
    const now = Date.now();

    return await ctx.db.insert("departments", {
      name: args.name,
      description: args.description,
      code: args.code,
      createdAt: now,
      updatedAt: now,
      createdBy: admin.authId,
      isActive: true,
    });
  },
});

export const listDepartments = query({
  handler: async (ctx) => {
    const departments = await ctx.db.query("departments").collect();

    // Never expose private fields - public access returns only safe fields
    return departments.map((d) => ({
      _id: d._id,
      name: d.name,
      code: d.code,
      isActive: d.isActive,
    }));
  },
});

export const getDepartment = query({
  args: { departmentId: v.id("departments") },
  handler: async (ctx, args) => {
    const betterAuthUser = await authComponent.safeGetAuthUser(ctx);
    if (!betterAuthUser) throw new Error("Not authenticated");

    const currentUser = await ctx.db
      .query("user")
      .withIndex("authId", (q: any) => q.eq("authId", betterAuthUser._id as string))
      .first();

    if (
      !currentUser ||
      currentUser.isBlocked ||
      !currentUser.registrationCompleted
    ) {
      throw new Error("Account issues");
    }

    const department = await ctx.db.get(args.departmentId);
    if (!department) throw new Error("Department not found");

    // Check if user is admin (can see all details)
    const isAdmin = currentUser.role === "admin";

    const departmentMembership = currentUser.role === "department_admin"
      ? await ctx.db
          .query("department_members")
          .withIndex("by_department_user", (q: any) =>
            q
              .eq("departmentId", args.departmentId)
              .eq("userId", currentUser.authId),
          )
          .first()
      : null;
    const canManageDepartment =
      isAdmin ||
      (currentUser.role === "department_admin" &&
        currentUser.departmentId === args.departmentId &&
        departmentMembership?.role === "admin");

    // Return different levels of detail based on access
    if (canManageDepartment) {
      // Full access - include members with details
      const members = await ctx.db
        .query("department_members")
        .withIndex("by_department", (q: any) => q.eq("departmentId", args.departmentId))
        .collect();

      const memberDetails = await Promise.all(
        members.map(async (member) => {
          const memberUser = await ctx.db
            .query("user")
            .withIndex("authId", (q: any) => q.eq("authId", member.userId))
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

      return {
        id: department._id,
        name: department.name,
        description: department.description,
        code: department.code,
        createdAt: department.createdAt,
        updatedAt: department.updatedAt,
        createdBy: department.createdBy,
        isActive: department.isActive,
        members: memberDetails,
      };
    }

    // Non-member public view - hide sensitive fields
    return {
      id: department._id,
      name: department.name,
      code: department.code,
      isActive: department.isActive,
    };
  },
});

export const updateDepartment = mutation({
  args: {
    departmentId: v.id("departments"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await checkAdmin(ctx);

    const department = await ctx.db.get(args.departmentId);
    if (!department) throw new Error("Department not found");

    const updates: Record<string, unknown> = {};
    if (args.name !== undefined) updates.name = args.name;
    if (args.description !== undefined) updates.description = args.description;
    if (args.isActive !== undefined) updates.isActive = args.isActive;

    await ctx.db.patch(args.departmentId, {
      ...updates,
      updatedAt: Date.now(),
    });

    return { success: true };
  },
});

export const deleteDepartment = mutation({
  args: { departmentId: v.id("departments") },
  handler: async (ctx, args) => {
    await checkAdmin(ctx);

    const department = await ctx.db.get(args.departmentId);
    if (!department) throw new Error("Department not found");

    // Check for department projects before proceeding
    const deptProjects = await ctx.db
      .query("projects")
      .withIndex("by_department", (q: any) => q.eq("departmentId", args.departmentId))
      .collect();

    if (deptProjects.length > 0) {
      throw new Error(
        `Cannot delete department with ${deptProjects.length} active project(s). Remove or reassign projects first.`
      );
    }

    // Remove department from all users
    const usersInDept = await ctx.db
      .query("user")
      .withIndex("by_department", (q: any) => q.eq("departmentId", args.departmentId))
      .collect();

    for (const user of usersInDept) {
      await ctx.db.patch(user._id, { departmentId: undefined });
    }

    // Remove user from all department_members
    const memberships = await ctx.db
      .query("department_members")
      .withIndex("by_department", (q: any) => q.eq("departmentId", args.departmentId))
      .collect();

    for (const membership of memberships) {
      await ctx.db.delete(membership._id);
    }

    // Delete department
    await ctx.db.delete(args.departmentId);

    return { success: true, projectsAffected: 0 };
  },
});

export const addDepartmentMember = mutation({
  args: {
    departmentId: v.id("departments"),
    userId: v.string(),
    role: v.union(v.literal("admin"), v.literal("member")),
  },
  handler: async (ctx, args) => {
    await checkDepartmentAdmin(ctx, args.departmentId);

    const department = await ctx.db.get(args.departmentId);
    if (!department) throw new Error("Department not found");

    const user = await ctx.db
      .query("user")
      .withIndex("authId", (q: any) => q.eq("authId", args.userId))
      .first();

    if (!user) throw new Error("User not found");
    if (
      args.role === "admin" &&
      (user.role !== "department_admin" ||
        user.departmentId !== args.departmentId)
    ) {
      throw new Error(
        "Department admin membership requires the department_admin application role and matching department",
      );
    }

    // Check if already a member
    const existing = await ctx.db
      .query("department_members")
      .withIndex("by_department_user", (q: any) =>
        q.eq("departmentId", args.departmentId).eq("userId", args.userId),
      )
      .first();

    if (existing) throw new Error("User is already a department member");

    await ctx.db.insert("department_members", {
      departmentId: args.departmentId,
      userId: args.userId,
      role: args.role,
      joinedAt: Date.now(),
    });

    return { success: true };
  },
});

export const removeDepartmentMember = mutation({
  args: {
    departmentId: v.id("departments"),
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    await checkDepartmentAdmin(ctx, args.departmentId);

    const existing = await ctx.db
      .query("department_members")
      .withIndex("by_department_user", (q: any) =>
        q.eq("departmentId", args.departmentId).eq("userId", args.userId),
      )
      .first();

    if (!existing) throw new Error("User is not a department member");

    await ctx.db.delete(existing._id);
    return { success: true };
  },
});

// Assign a project to a department (department_admin or admin only)
export const assignProjectToDepartment = mutation({
  args: {
    projectId: v.id("projects"),
    departmentId: v.id("departments"),
  },
  handler: async (ctx, args) => {
    const actor = await checkDepartmentAdmin(ctx, args.departmentId);
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    if (
      actor.role !== "admin" &&
      project.departmentId !== undefined &&
      project.departmentId !== args.departmentId
    ) {
      throw new Error("Unauthorized: Cannot move a project across departments");
    }

    const department = await ctx.db.get(args.departmentId);
    if (!department) throw new Error("Department not found");

    await ctx.db.patch(args.projectId, {
      departmentId: args.departmentId,
      updatedAt: Date.now(),
    });

    return { success: true };
  },
});

// Remove a project from department (assign to none)
export const removeProjectFromDepartment = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) throw new Error("Project not found");

    if (!project.departmentId) throw new Error("Project is not assigned to a department");

    await checkDepartmentAdmin(ctx, project.departmentId);

    await ctx.db.patch(args.projectId, {
      departmentId: undefined,
      updatedAt: Date.now(),
    });

    return { success: true };
  },
});

// List projects for a department (department admin only)
export const listDepartmentProjects = query({
  args: { departmentId: v.id("departments") },
  handler: async (ctx, args) => {
    await checkDepartmentAdmin(ctx, args.departmentId);

    const projects = await ctx.db
      .query("projects")
      .withIndex("by_department", (q: any) => q.eq("departmentId", args.departmentId))
      .collect();

    return projects;
  },
});

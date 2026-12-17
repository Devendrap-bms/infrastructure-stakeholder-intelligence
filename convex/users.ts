import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { writeAudit } from "./audit";
import { authComponent } from "./auth";

async function getCurrentAppUser(ctx: any) {
  const betterAuthUser = await authComponent.safeGetAuthUser(ctx);
  if (!betterAuthUser) return null;

  const user = await ctx.db
    .query("user")
    .withIndex("authId", (q: any) => q.eq("authId", betterAuthUser._id as string))
    .first();

  return user ?? null;
}

// Helper to check admin access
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

export const completeRegistration = mutation({
  args: {
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentAppUser(ctx);
    if (!user) throw new Error("Not authenticated");
    if (user.isBlocked) throw new Error("Account is blocked");

    const trimmedName = args.name.trim();
    if (trimmedName.length === 0) throw new Error("Name cannot be empty");

    if (user.registrationCompleted) {
      if (user.name !== trimmedName) {
        throw new Error("Registration already completed");
      }

      return {
        success: true,
        profile: user,
        role: user.role,
        departmentId: user.departmentId ?? null,
      };
    }

    await ctx.db.patch(user._id, {
      name: trimmedName,
      registrationCompleted: true,
    });

    const profile = await ctx.db
      .query("user")
      .withIndex("authId", (q: any) => q.eq("authId", user.authId))
      .first();
    if (!profile || !profile.registrationCompleted || profile.name !== trimmedName) {
      throw new Error("Profile persistence could not be verified");
    }

    return {
      success: true,
      profile,
      role: profile.role,
      departmentId: profile.departmentId ?? null,
    };
  },
});

export const getRegistrationStatus = query({
  handler: async (ctx) => {
    const betterAuthUser = await authComponent.safeGetAuthUser(ctx);
    if (!betterAuthUser) {
      return {
        authenticated: false,
        profileCreated: false,
        registrationCompleted: false,
        isBlocked: false,
        accountActive: false,
        role: null,
        departmentId: null,
        permittedApplicationAccess: false,
      };
    }

    const user = await ctx.db
      .query("user")
      .withIndex("authId", (q: any) => q.eq("authId", betterAuthUser._id as string))
      .first();

    if (!user) {
      return {
        authenticated: true,
        profileCreated: false,
        registrationCompleted: false,
        isBlocked: false,
        accountActive: false,
        role: null,
        departmentId: null,
        permittedApplicationAccess: false,
      };
    }

    return {
      authenticated: true,
      profileCreated: true,
      registrationCompleted: user.registrationCompleted,
      isBlocked: user.isBlocked,
      accountActive: !user.isBlocked,
      role: user.role,
      departmentId: user.departmentId ?? null,
      permittedApplicationAccess: user.registrationCompleted && !user.isBlocked,
    };
  },
});

// Internal-only, single-use first-admin provisioning. It is not exposed to
// the public API and refuses to create an additional admin.
export const provisionFirstAdmin = internalMutation({
  args: { authId: v.string() },
  handler: async (ctx, args) => {
    const existingAdmin = await ctx.db
      .query("user")
      .filter((q) => q.eq(q.field("role"), "admin"))
      .first();
    if (existingAdmin) {
      throw new Error("A platform administrator already exists");
    }

    const target = await ctx.db
      .query("user")
      .withIndex("authId", (q) => q.eq("authId", args.authId))
      .first();
    if (!target) throw new Error("User not found");
    if (target.isBlocked) throw new Error("Account is blocked");

    await ctx.db.patch(target._id, {
      role: "admin",
      verificationStatus: "verified",
    });

    return { success: true };
  },
});

export const assignRole = mutation({
  args: {
    userId: v.id("user"),
    role: v.union(
      v.literal("admin"),
      v.literal("department_admin"),
      v.literal("project_manager"),
      v.literal("analyst"),
      v.literal("citizen"),
    ),
  },
  handler: async (ctx, args) => {
    const admin = await checkAdmin(ctx);

    const user = await ctx.db.get(args.userId);
    if (!user) throw new Error("User not found");

    await ctx.db.patch(args.userId, { role: args.role });
    await writeAudit(
      ctx,
      admin,
      "user.role_changed",
      "user",
      args.userId,
      `Role changed from ${user.role} to ${args.role}`,
    );
    return { success: true };
  },
});

// List all users (admin only)
export const listUsers = query({
  handler: async (ctx) => {
    await checkAdmin(ctx);
    return await ctx.db.query("user").collect();
  },
});

// Search users (admin only)
export const searchUsers = query({
  args: {
    search: v.string(),
    role: v.optional(
      v.union(
        v.literal("admin"),
        v.literal("department_admin"),
        v.literal("project_manager"),
        v.literal("analyst"),
        v.literal("citizen"),
      ),
    ),
    registrationCompleted: v.optional(v.boolean()),
    isBlocked: v.optional(v.boolean()),
    departmentId: v.optional(v.id("departments")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await checkAdmin(ctx);

    let results = await ctx.db.query("user").collect();

    // Filter by search term (exact match on name or email)
    if (args.search) {
      results = results.filter((u: any) =>
        u.name.includes(args.search) || u.email.includes(args.search)
      );
    }

    // Filter by role
    if (args.role) {
      results = results.filter((u: any) => u.role === args.role);
    }

    // Filter by registrationCompleted
    if (args.registrationCompleted !== undefined) {
      results = results.filter((u: any) => u.registrationCompleted === args.registrationCompleted);
    }

    // Filter by isBlocked
    if (args.isBlocked !== undefined) {
      results = results.filter((u: any) => u.isBlocked === args.isBlocked);
    }

    // Filter by department
    if (args.departmentId !== undefined) {
      results = results.filter((u: any) => u.departmentId === args.departmentId);
    }

    // Apply limit
    if (args.limit) {
      results = results.slice(0, args.limit);
    }

    return results;
  },
});

// Assign department to user
export const assignDepartmentToUser = mutation({
  args: {
    userId: v.id("user"),
    departmentId: v.id("departments"),
  },
  handler: async (ctx, args) => {
    const admin = await checkAdmin(ctx);

    const user = await ctx.db.get(args.userId);
    if (!user) throw new Error("User not found");

    const department = await ctx.db.get(args.departmentId);
    if (!department) throw new Error("Department not found");

    await ctx.db.patch(args.userId, { departmentId: args.departmentId });
    return { success: true };
  },
});

// Remove department from user
export const removeDepartmentFromUser = mutation({
  args: {
    userId: v.id("user"),
  },
  handler: async (ctx, args) => {
    const admin = await checkAdmin(ctx);

    const user = await ctx.db.get(args.userId);
    if (!user) throw new Error("User not found");

    await ctx.db.patch(args.userId, { departmentId: undefined });
    return { success: true };
  },
});

// Get account status for a user
export const getAccountStatus = query({
  args: { userId: v.id("user") },
  handler: async (ctx, args) => {
    await checkAdmin(ctx);

    const user = await ctx.db.get(args.userId);
    if (!user) throw new Error("User not found");

    const department = user.departmentId
      ? await ctx.db.get(user.departmentId)
      : null;

    return {
      userId: user.authId,
      name: user.name,
      email: user.email,
      role: user.role,
      verificationStatus: user.verificationStatus,
      isBlocked: user.isBlocked,
      registrationCompleted: user.registrationCompleted,
      createdAt: user.createdAt,
      department: department
        ? {
            id: department._id,
            name: department.name,
            code: department.code,
          }
        : null,
    };
  },
});

// Block or unblock a user
export const updateUserAccountStatus = mutation({
  args: {
    userId: v.id("user"),
    isBlocked: v.boolean(),
  },
  handler: async (ctx, args) => {
    const admin = await checkAdmin(ctx);

    const user = await ctx.db.get(args.userId);
    if (!user) throw new Error("User not found");

    await ctx.db.patch(args.userId, { isBlocked: args.isBlocked });
    await writeAudit(
      ctx,
      admin,
      args.isBlocked ? "user.blocked" : "user.unblocked",
      "user",
      args.userId,
      args.isBlocked ? "Account blocked" : "Account unblocked",
    );
    return { success: true };
  },
});
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getCurrentAppUser } from "./access";
import { notifyUser } from "./notifications";
import { languageValidator } from "./project_fields";

const PHONE = /^\+?[0-9][0-9\s-]{6,17}$/;

function clean(value: string | undefined, max: number): string | undefined {
  if (value === undefined) return undefined;
  const t = value.trim();
  if (t.length > max) throw new Error(`Value too long (max ${max} characters)`);
  return t.length === 0 ? undefined : t;
}

// Own profile only. Never returns another user's data.
export const getMyProfile = query({
  args: {},
  handler: async (ctx: any) => {
    const user = await getCurrentAppUser(ctx);
    if (!user) return null;
    const department = user.departmentId
      ? await ctx.db.get(user.departmentId)
      : null;
    return {
      name: user.name,
      email: user.email,
      role: user.role,
      verificationStatus: user.verificationStatus,
      requestedRole: user.requestedRole ?? null,
      registrationCompleted: user.registrationCompleted,
      phone: user.phone ?? null,
      preferredLanguage: user.preferredLanguage ?? "en",
      state: user.state ?? null,
      district: user.district ?? null,
      city: user.city ?? null,
      designation: user.designation ?? null,
      departmentName: department?.name ?? null,
    };
  },
});

/**
 * Completes or edits the signed-in user's own profile.
 * It never changes role, department, verification status or blocked state.
 */
export const saveMyProfile = mutation({
  args: {
    name: v.string(),
    phone: v.optional(v.string()),
    preferredLanguage: languageValidator,
    state: v.string(),
    district: v.string(),
    city: v.optional(v.string()),
    designation: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    const user = await getCurrentAppUser(ctx);
    if (!user) throw new Error("Not authenticated");
    if (user.isBlocked) throw new Error("Account is blocked");

    const name = clean(args.name, 100);
    if (!name || name.length < 2)
      throw new Error("Full name must be at least 2 characters");
    const state = clean(args.state, 80);
    const district = clean(args.district, 80);
    if (!state) throw new Error("State is required");
    if (!district) throw new Error("District is required");
    const phone = clean(args.phone, 20);
    if (phone && !PHONE.test(phone))
      throw new Error("Phone number is not valid");
    const city = clean(args.city, 80);

    const isOfficial = user.role !== "citizen";
    const designation = isOfficial ? clean(args.designation, 100) : undefined;
    if (isOfficial && !designation)
      throw new Error("Designation is required for officials");

    await ctx.db.patch(user._id, {
      name,
      phone,
      preferredLanguage: args.preferredLanguage,
      state,
      district,
      city,
      designation,
      registrationCompleted: true,
      profileCompletedAt: user.profileCompletedAt ?? Date.now(),
    });
    return { success: true, role: user.role };
  },
});

// Lets any active user change only their preferred language (Settings page).
export const setPreferredLanguage = mutation({
  args: { preferredLanguage: languageValidator },
  handler: async (ctx: any, args) => {
    const user = await getCurrentAppUser(ctx);
    if (!user) throw new Error("Not authenticated");
    if (user.isBlocked) throw new Error("Account is blocked");
    await ctx.db.patch(user._id, { preferredLanguage: args.preferredLanguage });
    return { success: true };
  },
});


const REQUESTABLE_ROLES = v.union(
  v.literal("project_manager"),
  v.literal("department_admin"),
  v.literal("analyst"),
);

// A citizen asks for official access. Nothing changes until an administrator approves.
export const requestOfficialRole = mutation({
  args: { role: REQUESTABLE_ROLES },
  handler: async (ctx: any, args) => {
    const user = await getCurrentAppUser(ctx);
    if (!user) throw new Error("Not authenticated");
    if (user.isBlocked) throw new Error("Account is blocked");
    if (user.role !== "citizen") throw new Error("You already have an official role");
    if (user.requestedRole === args.role) return { success: true, unchanged: true };

    await ctx.db.patch(user._id, { requestedRole: args.role, requestedRoleAt: Date.now() });
    const admins = (await ctx.db.query("user").collect()).filter((u: any) => u.role === "admin" && !u.isBlocked);
    for (const admin of admins) {
      await notifyUser(ctx, admin.authId, {
        type: "access.requested",
        title: "Official access requested",
        body: `${user.name} asked for the ${args.role.replace("_", " ")} role.`,
        link: `/admin/users/${user._id}`,
      });
    }
    return { success: true, unchanged: false };
  },
});

export const cancelOfficialRoleRequest = mutation({
  args: {},
  handler: async (ctx: any) => {
    const user = await getCurrentAppUser(ctx);
    if (!user) throw new Error("Not authenticated");
    await ctx.db.patch(user._id, { requestedRole: undefined, requestedRoleAt: undefined });
    return { success: true };
  },
});
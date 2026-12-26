import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireRole } from "./access";
import { writeAudit } from "./audit";

// Called by Better Auth's sendResetPassword hook. There is no email provider,
// so the token is stored for an administrator to hand over out-of-band.
export const recordRequest = internalMutation({
  args: {
    userAuthId: v.string(),
    email: v.string(),
    token: v.string(),
    expiresAt: v.number(),
  },
  handler: async (ctx: any, args) => {
    const earlier = await ctx.db
      .query("password_reset_requests")
      .withIndex("by_user", (q: any) => q.eq("userAuthId", args.userAuthId))
      .collect();
    for (const row of earlier) {
      if (row.status === "pending")
        await ctx.db.patch(row._id, { status: "expired" });
    }
    await ctx.db.insert("password_reset_requests", {
      userAuthId: args.userAuthId,
      email: args.email,
      token: args.token,
      status: "pending",
      requestedAt: Date.now(),
      expiresAt: args.expiresAt,
    });
  },
});

// Administrators only. The token itself is never included in this list.
export const listPasswordResetRequests = query({
  args: {},
  handler: async (ctx: any) => {
    await requireRole(ctx, ["admin"]);
    const rows = await ctx.db
      .query("password_reset_requests")
      .withIndex("by_status", (q: any) => q.eq("status", "pending"))
      .order("desc")
      .take(100);
    const delivered = await ctx.db
      .query("password_reset_requests")
      .withIndex("by_status", (q: any) => q.eq("status", "delivered"))
      .order("desc")
      .take(50);
    const now = Date.now();
    return [...rows, ...delivered].map((r: any) => ({
      _id: r._id,
      email: r.email,
      requestedAt: r.requestedAt,
      expiresAt: r.expiresAt,
      deliveredAt: r.deliveredAt ?? null,
      status:
        r.status !== "expired" && r.expiresAt <= now ? "expired" : r.status,
    }));
  },
});

// Administrators only. Reveals the one-time token and records who did so.
export const revealPasswordResetToken = mutation({
  args: { requestId: v.id("password_reset_requests") },
  handler: async (ctx: any, args) => {
    const admin = await requireRole(ctx, ["admin"]);
    const row = await ctx.db.get(args.requestId);
    if (!row) throw new Error("Request not found");
    if (row.status === "expired" || row.expiresAt <= Date.now()) {
      throw new Error("This reset request has expired");
    }
    await ctx.db.patch(args.requestId, {
      status: "delivered",
      deliveredBy: admin.authId,
      deliveredAt: Date.now(),
    });
    await writeAudit(
      ctx,
      admin,
      "password_reset.token_revealed",
      "password_reset_request",
      args.requestId,
      `Reset link revealed for ${row.email}`,
    );
    return { token: row.token, expiresAt: row.expiresAt };
  },
});
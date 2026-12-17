import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireRole } from "./access";

export async function writeAudit(
  ctx: any,
  actor: { authId: string; role: string },
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
) {
  await ctx.db.insert("audit_logs", {
    actorAuthId: actor.authId,
    actorRole: actor.role,
    action,
    entityType,
    entityId,
    summary,
    createdAt: Date.now(),
  });
}

// Administrators only: platform-wide audit trail, newest first.
export const listAuditLogs = query({
  args: {
    limit: v.optional(v.number()),
    entityType: v.optional(v.string()),
  },
  handler: async (ctx: any, args) => {
    await requireRole(ctx, ["admin"]);
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
    const rows = await ctx.db
      .query("audit_logs")
      .withIndex("by_createdAt")
      .order("desc")
      .take(args.entityType ? 500 : limit);
    const filtered = args.entityType
      ? rows.filter((r: any) => r.entityType === args.entityType)
      : rows;
    const page = filtered.slice(0, limit);
    const users = await ctx.db.query("user").collect();
    const names = new Map<string, string>(users.map((u: any) => [u.authId, u.name]));
    return page.map((row: any) => ({ ...row, actorName: names.get(row.actorAuthId) ?? null }));
  },
});
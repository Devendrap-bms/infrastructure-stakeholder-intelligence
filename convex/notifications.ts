import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireActiveUser } from "./access";

export async function notifyUser(
  ctx: any,
  userAuthId: string,
  note: { type: string; title: string; body: string; link?: string },
) {
  await ctx.db.insert("notifications", {
    userAuthId,
    type: note.type,
    title: note.title,
    body: note.body,
    link: note.link,
    read: false,
    createdAt: Date.now(),
  });
}

export const listMyNotifications = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx: any, args) => {
    const user = await requireActiveUser(ctx);
    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);
    return await ctx.db
      .query("notifications")
      .withIndex("by_user", (q: any) => q.eq("userAuthId", user.authId))
      .order("desc")
      .take(limit);
  },
});

export const getUnreadNotificationCount = query({
  args: {},
  handler: async (ctx: any) => {
    const user = await requireActiveUser(ctx);
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_unread", (q: any) =>
        q.eq("userAuthId", user.authId).eq("read", false),
      )
      .take(100);
    return unread.length;
  },
});

export const markNotificationRead = mutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx: any, args) => {
    const user = await requireActiveUser(ctx);
    const note = await ctx.db.get(args.notificationId);
    if (!note || note.userAuthId !== user.authId) {
      throw new Error("Notification not found");
    }
    if (!note.read) await ctx.db.patch(args.notificationId, { read: true });
    return { success: true };
  },
});

export const markAllNotificationsRead = mutation({
  args: {},
  handler: async (ctx: any) => {
    const user = await requireActiveUser(ctx);
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_unread", (q: any) =>
        q.eq("userAuthId", user.authId).eq("read", false),
      )
      .take(200);
    for (const note of unread) await ctx.db.patch(note._id, { read: true });
    return { updated: unread.length };
  },
});
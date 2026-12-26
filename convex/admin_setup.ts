import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

/**
 * Makes an existing account an administrator. It is an internal function, so it can only
 * be run by someone with access to the Convex deployment (CLI or dashboard), never from
 * the website. Use it once to create the first admin; after that, admins approve access
 * requests from the Users page.
 *
 *   bunx convex run admin_setup:promoteToAdmin '{"email":"you@example.com"}'
 */
export const promoteToAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx: any, args) => {
    const email = args.email.trim().toLowerCase();
    const user = (await ctx.db.query("user").collect()).find(
      (u: any) => u.email.toLowerCase() === email,
    );
    if (!user) {
      throw new Error("No account has that email. Sign up on the website first, then run this again.");
    }
    await ctx.db.patch(user._id, {
      role: "admin",
      verificationStatus: "verified",
      requestedRole: undefined,
      requestedRoleAt: undefined,
    });
    return { success: true, email: user.email, role: "admin" };
  },
});
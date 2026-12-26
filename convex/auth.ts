import {
  type AuthFunctions,
  createClient,
  type GenericCtx,
} from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { betterAuth } from "better-auth/minimal";
import { components, internal } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { internalAction, query } from "./_generated/server";
import authConfig from "./auth.config";

const siteUrl = process.env.SITE_URL!;
// Origins the browser may call from: SITE_URL plus an optional comma-separated
// TRUSTED_ORIGINS list (for example http://127.0.0.1:3000 during development).
const trustedOrigins = [
  siteUrl,
  ...(process.env.TRUSTED_ORIGINS ?? "").split(","),
]
  .map((origin) => origin?.trim())
  .filter((origin): origin is string => !!origin);
const authFunctions: AuthFunctions = internal.auth;

export const authComponent = createClient<DataModel>(components.betterAuth, {
  authFunctions,
  triggers: {
    user: {
      onCreate: async (ctx, authUser) => {
        await ctx.db.insert("user", {
          authId: authUser._id,
          name: authUser.name ?? "",
          email: authUser.email,
          role: "citizen",
          verificationStatus: "unverified",
          isBlocked: false,
          registrationCompleted: false,
          createdAt: Date.now(),
        });
      },
      onDelete: async (ctx, authUser) => {
        const profile = await ctx.db
          .query("user")
          .withIndex("authId", (q) => q.eq("authId", authUser._id))
          .first();
        if (profile) await ctx.db.delete(profile._id);
      },
    },
  },
});

export const { onCreate, onUpdate, onDelete } = authComponent.triggersApi();

const PASSWORD_RESET_TTL_SECONDS = 60 * 60;
const SESSION_INACTIVITY_SECONDS = 60 * 60 * 3;
const SESSION_REFRESH_SECONDS = 60 * 15;

export function createAuth(ctx: GenericCtx<DataModel>) {
  return betterAuth({
    baseURL: siteUrl,
    trustedOrigins,
    secret: process.env.BETTER_AUTH_SECRET,
    database: authComponent.adapter(ctx),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      // No email provider is configured. Reset requests are queued for an
      // administrator, who hands the one-time link over out-of-band.
      resetPasswordTokenExpiresIn: PASSWORD_RESET_TTL_SECONDS,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        if (!("runMutation" in ctx)) return;
        await (
          ctx as {
            runMutation: (ref: unknown, args: unknown) => Promise<unknown>;
          }
        ).runMutation(internal.password_reset.recordRequest, {
          userAuthId: user.id,
          email: user.email,
          token,
          expiresAt: Date.now() + PASSWORD_RESET_TTL_SECONDS * 1000,
        });
      },
    },
    // Proposed policy (to be confirmed): 3 hours of inactivity. Better Auth
    // refreshes a session when it is used after updateAge. It has no absolute
    // lifetime setting, so the 12-hour maximum is not enforced here.
    session: {
      expiresIn: SESSION_INACTIVITY_SECONDS,
      updateAge: SESSION_REFRESH_SECONDS,
    },
    plugins: [convex({ authConfig })],
  });
}
export const rotateKeys = internalAction({
  args: {},
  handler: async (ctx) => {
    const auth = createAuth(ctx);
    return await auth.api.rotateKeys();
  },
});
export const getUserWithRole = query({
  args: {},
  handler: async (ctx) => {
    // Use safeGetAuthUser for proper session validation
    const betterAuthUser = await authComponent.safeGetAuthUser(ctx);
    if (!betterAuthUser) return null;

    const user = await ctx.db
      .query("user")
      .withIndex("authId", (q) => q.eq("authId", betterAuthUser._id as string))
      .first();

    if (!user) return null;

    return {
      email: user.email,
      name: user.name,
      preferredLanguage: user.preferredLanguage ?? "en",
      subject: betterAuthUser._id as string,
      role: user.role,
      departmentId: user.departmentId ?? null,
      profileCreated: true,
      registrationCompleted: user.registrationCompleted,
      isBlocked: user.isBlocked,
      permittedApplicationAccess:
        user.registrationCompleted && !user.isBlocked,
    };
  },
});
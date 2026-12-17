import { authComponent } from "./auth";

export type AppRole =
  | "admin"
  | "department_admin"
  | "project_manager"
  | "analyst"
  | "citizen";

export const OFFICIAL_ROLES: AppRole[] = [
  "admin",
  "department_admin",
  "project_manager",
  "analyst",
];

export async function getCurrentAppUser(ctx: any) {
  const betterAuthUser = await authComponent.safeGetAuthUser(ctx);
  if (!betterAuthUser) return null;
  const user = await ctx.db
    .query("user")
    .withIndex("authId", (q: any) =>
      q.eq("authId", betterAuthUser._id as string),
    )
    .first();
  return user ?? null;
}

/** Signed in, not blocked, profile completed. Throws otherwise. */
export async function requireActiveUser(ctx: any) {
  const user = await getCurrentAppUser(ctx);
  if (!user) throw new Error("Not authenticated");
  if (user.isBlocked) throw new Error("Account is blocked");
  if (!user.registrationCompleted)
    throw new Error("Profile completion required");
  return user;
}

export async function requireRole(ctx: any, roles: AppRole[]) {
  const user = await requireActiveUser(ctx);
  if (!roles.includes(user.role)) {
    throw new Error("Unauthorized: insufficient role");
  }
  return user;
}

/**
 * Stable pseudonym for a citizen within one project. Officials see this
 * instead of the citizen's name or email. The same citizen gets a different
 * alias in each project so feedback cannot be linked across projects.
 */
export function citizenAlias(
  projectId: string,
  authId: string | undefined,
): string {
  if (!authId) return "Citizen (unlinked)";
  const input = `${projectId}:${authId}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  const code = (
    h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")
  )
    .slice(0, 6)
    .toUpperCase();
  return `Citizen-${code}`;
}
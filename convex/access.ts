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
    throw new Error("You don't have permission to access this resource");
  }
  return user;
}

export async function isProjectMember(
  ctx: any,
  projectId: string,
  userId: string,
) {
  return await ctx.db
    .query("project_members")
    .withIndex("project_user", (q: any) =>
      q.eq("projectId", projectId).eq("userId", userId),
    )
    .first();
}

/**
 * Strict user-level project isolation:
 * - Citizens: read-only viewer access for published projects only.
 * - Admins: owner access ONLY for projects they created (ownerId === authId).
 * - Other official roles (department_admin, project_manager, analyst):
 *   access ONLY for projects they own or are explicitly assigned to in project_members.
 */
export async function getProjectAccessRole(
  ctx: any,
  project: any,
  user: { authId: string; role: AppRole | string },
): Promise<"owner" | "editor" | "viewer" | "none"> {
  if (!project || !user) return "none";

  if (user.role === "citizen") {
    return project.publicationStatus === "published" ? "viewer" : "none";
  }

  if (user.role === "admin") {
    return project.ownerId === user.authId ? "owner" : "none";
  }

  if (project.ownerId === user.authId) return "owner";

  const membership = await isProjectMember(ctx, project._id, user.authId);
  if (!membership) return "none";
  return membership.role ?? "viewer";
}

export async function canReadProject(ctx: any, user: any, project: any) {
  return (await getProjectAccessRole(ctx, project, user)) !== "none";
}

export async function canManageProject(ctx: any, user: any, project: any) {
  if (!user || user.role === "citizen" || user.role === "analyst") return false;
  const role = await getProjectAccessRole(ctx, project, user);
  return role === "owner" || role === "editor";
}

export async function listAccessibleProjects(ctx: any, user: any): Promise<any[]> {
  if (!user) return [];

  if (user.role === "citizen") {
    return await ctx.db
      .query("projects")
      .withIndex("by_publicationStatus", (q: any) =>
        q.eq("publicationStatus", "published"),
      )
      .collect();
  }

  const owned = await ctx.db
    .query("projects")
    .withIndex("by_owner", (q: any) => q.eq("ownerId", user.authId))
    .collect();

  if (user.role === "admin") {
    return owned;
  }

  const memberships = await ctx.db
    .query("project_members")
    .withIndex("user_projects", (q: any) => q.eq("userId", user.authId))
    .collect();

  const map = new Map<string, any>(owned.map((p: any) => [p._id, p]));
  for (const m of memberships) {
    if (!map.has(m.projectId)) {
      const p = await ctx.db.get(m.projectId);
      if (p) map.set(p._id, p);
    }
  }
  return [...map.values()];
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
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { authComponent } from "./auth";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const applicationRoles = [
  "admin",
  "department_admin",
  "project_manager",
  "analyst",
  "citizen",
] as const;

async function seedProject(
  t: ReturnType<typeof convexTest>,
  role: (typeof applicationRoles)[number],
  publicationStatus:
    | "draft"
    | "planned"
    | "published"
    | "unpublished" = "draft",
  ownerId = "another-user",
) {
  const authId = `auth-${role}`;
  const { projectId, departmentId } = await t.run(async (ctx) => {
    const departmentId = await ctx.db.insert("departments", {
      name: "Test Department",
      description: "Test department",
      code: `TEST-${role}`,
      createdAt: 1,
      updatedAt: 1,
      createdBy: authId,
      isActive: true,
    });
    await ctx.db.insert("user", {
      authId,
      name: "Test User",
      email: `${role}@example.invalid`,
      role,
      verificationStatus: "verified",
      isBlocked: false,
      registrationCompleted: true,
      createdAt: 1,
      departmentId,
    });
    const projectId = await ctx.db.insert("projects", {
      name: "Lifecycle Project",
      description: "Lifecycle test project",
      category: "Roads",
      state: "Karnataka",
      district: "Bengaluru Urban",
      location: { lat: 1, lng: 1, address: "Test location" },
      startDate: 1,
      expectedEndDate: null,
      status: "planning",
      publicationStatus,
      createdAt: 1,
      updatedAt: 1,
      ownerId,
      departmentId,
    });
    return { projectId, departmentId };
  });

  vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
    _id: authId,
  } as never);

  return {
    authId,
    caller: t.withIdentity({ subject: authId }),
    departmentId,
    projectId,
  };
}

describe("Project publication lifecycle against the Convex test database", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(
    applicationRoles,
  )("%s can publish and unpublish only when authorized", async (role) => {
    const t = convexTest(schema, modules);
    const ownerId =
      role === "project_manager" ? `auth-${role}` : "another-user";
    const { caller, projectId } = await seedProject(t, role, "draft", ownerId);
    const canPublish = role === "admin" || role === "project_manager";

    if (canPublish) {
      await expect(
        caller.mutation(api.projects.publishProject, { projectId }),
      ).resolves.toEqual({ success: true });

      const published = await t.run((ctx) => ctx.db.get(projectId));
      expect(published?.publicationStatus).toBe("published");
      expect(published?.updatedAt).toBeGreaterThan(1);

      await expect(
        caller.mutation(api.projects.unpublishProject, { projectId }),
      ).resolves.toEqual({ success: true });

      const unpublished = await t.run((ctx) => ctx.db.get(projectId));
      expect(unpublished?.publicationStatus).toBe("unpublished");
    } else {
      const expectedError =
        role === "department_admin"
          ? "Department scope required"
          : "Project manager access required";
      await expect(
        caller.mutation(api.projects.publishProject, { projectId }),
      ).rejects.toThrow(expectedError);
      await expect(
        caller.mutation(api.projects.unpublishProject, { projectId }),
      ).rejects.toThrow(expectedError);

      const unchanged = await t.run((ctx) => ctx.db.get(projectId));
      expect(unchanged?.publicationStatus).toBe("draft");
    }
  });

  it("changes public visibility and exposes only public fields across transitions", async () => {
    const t = convexTest(schema, modules);
    const { caller, projectId } = await seedProject(
      t,
      "project_manager",
      "draft",
      "auth-project_manager",
    );

    await expect(
      caller.mutation(api.projects.unpublishProject, { projectId }),
    ).rejects.toThrow("Only published projects can be unpublished");
    await expect(
      t.query(api.projects.getPublishedProject, { projectId }),
    ).resolves.toBeNull();
    await expect(
      t.query(api.projects.listPublishedProjects, {}),
    ).resolves.toEqual([]);

    await caller.mutation(api.projects.publishProject, { projectId });
    const publicProject = await t.query(api.projects.getPublishedProject, {
      projectId,
    });
    expect(publicProject).toMatchObject({
      _id: projectId,
      publicationStatus: "published",
    });
    expect(publicProject).not.toHaveProperty("ownerId");
    expect(publicProject).not.toHaveProperty("departmentId");
    await expect(
      t.query(api.projects.listPublishedProjects, {}),
    ).resolves.toHaveLength(1);

    await caller.mutation(api.projects.unpublishProject, { projectId });
    await expect(
      t.query(api.projects.getPublishedProject, { projectId }),
    ).resolves.toBeNull();
    await expect(
      t.query(api.projects.listPublishedProjects, {}),
    ).resolves.toEqual([]);
  });

  it("prevents a project manager from reading a project in another department", async () => {
    const t = convexTest(schema, modules);
    const {
      caller,
      departmentId: ownDepartmentId,
      projectId,
    } = await seedProject(
      t,
      "project_manager",
      "draft",
      "auth-project_manager",
    );

    await t.run(async (ctx) => {
      const otherDepartmentId = await ctx.db.insert("departments", {
        name: "Other Department",
        description: "Separate department",
        code: "OTHER",
        createdAt: 1,
        updatedAt: 1,
        createdBy: "another-admin",
        isActive: true,
      });
      await ctx.db.patch(projectId, { departmentId: otherDepartmentId });
    });

    expect(ownDepartmentId).toBeDefined();
    await expect(
      caller.query(api.projects.getProject, { projectId }),
    ).resolves.toBeNull();
  });
});
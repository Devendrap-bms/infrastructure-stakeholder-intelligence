import { beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import { authComponent } from "./auth";
import { createProject, getProject } from "./projects";

const mockDb = {
  get: vi.fn(),
  insert: vi.fn(),
  query: vi.fn(),
};

const mockCtx = {
  db: mockDb,
  scheduler: { runAfter: vi.fn().mockResolvedValue(undefined) },
};

function configureUser(user: Record<string, unknown> | null) {
  mockDb.query.mockImplementation((table: string) => ({
    withIndex: vi.fn(() => ({
      first: vi.fn().mockResolvedValue(table === "user" ? user : null),
    })),
  }));
}

describe("Project authorization handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: "auth_user",
    } as never);
  });

  it("rejects project creation for authenticated citizens", async () => {
    configureUser({
      authId: "auth_user",
      role: "citizen",
      isBlocked: false,
      registrationCompleted: true,
    });

    await expect(
      (createProject as any)(mockCtx, {
        name: "Test",
        description: "Test",
        location: { lat: 1, lng: 1 },
        startDate: 1,
        expectedEndDate: null,
      }),
    ).rejects.toThrow("Project manager access required");
    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("persists projects only for an authorized project manager", async () => {
    configureUser({
      authId: "auth_user",
      role: "project_manager",
      isBlocked: false,
      registrationCompleted: true,
    });
    mockDb.insert
      .mockResolvedValueOnce("project_1")
      .mockResolvedValueOnce("member_1");

    const projectId = await (createProject as any)(mockCtx, {
      name: "Test",
      description: "Test",
      location: { lat: 1, lng: 1 },
      startDate: 1,
      expectedEndDate: null,
    });

    expect(projectId).toBe("project_1");
    expect(mockDb.insert).toHaveBeenNthCalledWith(
      1,
      "projects",
      expect.objectContaining({
        name: "Test",
        ownerId: "auth_user",
        publicationStatus: "draft",
      }),
    );
    expect(mockDb.insert).toHaveBeenNthCalledWith(
      2,
      "project_members",
      expect.objectContaining({
        projectId: "project_1",
        userId: "auth_user",
        role: "owner",
      }),
    );
    expect(mockCtx.scheduler.runAfter).toHaveBeenCalledWith(
      0,
      internal.graph.autoLinkHistoricalEvidenceToProjects,
      { projectId: "project_1" },
    );
  });

  it("does not expose draft project details to citizens", async () => {
    configureUser({
      authId: "auth_user",
      role: "citizen",
      isBlocked: false,
      registrationCompleted: true,
    });
    mockDb.get.mockResolvedValue({
      _id: "project_1",
      name: "Draft",
      publicationStatus: "draft",
      ownerId: "another_user",
      privateRiskData: "restricted",
    });

    const project = await (getProject as any)(mockCtx, {
      projectId: "project_1",
    });

    expect(project).toBeNull();
  });
});

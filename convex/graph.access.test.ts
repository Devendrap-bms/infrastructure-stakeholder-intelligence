import { beforeEach, describe, expect, it, vi } from "vitest";
import { authComponent } from "./auth";
import { createEntity } from "./graph";

describe("Knowledge graph write authorization", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: "auth_user",
    } as never);
  });

  it("denies graph writes to project viewers", async () => {
    const db = {
      get: vi.fn().mockResolvedValue({
        _id: "project_1",
        ownerId: "another_user",
      }),
      insert: vi.fn(),
      query: vi.fn((table: string) => ({
        withIndex: vi.fn(() => ({
          first: vi.fn().mockResolvedValue(
            table === "user"
              ? {
                  authId: "auth_user",
                  registrationCompleted: true,
                  isBlocked: false,
                }
              : { role: "viewer" },
          ),
        })),
      })),
    };

    await expect(
      (createEntity as any)(
        { db },
        {
          projectId: "project_1",
          entityType: "location",
          name: "River",
        },
      ),
    ).rejects.toThrow("Project editor access required");
    expect(db.insert).not.toHaveBeenCalled();
  });
});

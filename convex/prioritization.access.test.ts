import { beforeEach, describe, expect, it, vi } from "vitest";
import { authComponent } from "./auth";
import { getProjectPriority } from "./prioritization";

describe("Prioritization authorization", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: "auth_user",
    } as never);
  });

  it("blocks application access until registration is complete", async () => {
    const db = {
      get: vi.fn(),
      query: vi.fn(() => ({
        withIndex: vi.fn(() => ({
          first: vi.fn().mockResolvedValue({
            authId: "auth_user",
            isBlocked: false,
            registrationCompleted: false,
          }),
        })),
      })),
    };

    await expect(
      (getProjectPriority as any)({ db }, { projectId: "project_1" }),
    ).rejects.toThrow("Account not registered");
    expect(db.get).not.toHaveBeenCalled();
  });
});

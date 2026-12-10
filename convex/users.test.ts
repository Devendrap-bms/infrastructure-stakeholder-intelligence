import { describe, expect, it, vi, beforeEach } from "vitest";
import { completeRegistration, getRegistrationStatus } from "./users";
import { authComponent } from "./auth";

// Mock ctx
const mockDb = {
  get: vi.fn(),
  query: vi.fn(),
  patch: vi.fn(),
};

const mockCtx = {
  db: mockDb,
};

describe("Registration Completion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("Should successfully complete registration", async () => {
    const authId = "auth_123";
    const user = {
      _id: "user_123",
      authId,
      name: "",
      email: "test@example.com",
      role: "citizen",
      departmentId: undefined,
      registrationCompleted: false,
      isBlocked: false,
    };

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({ _id: authId } as any);
    const first = vi
      .fn()
      .mockResolvedValueOnce(user)
      .mockResolvedValueOnce({
        ...user,
        name: "Test User",
        registrationCompleted: true,
      });
    mockDb.query.mockReturnValue({
      withIndex: vi.fn().mockReturnValue({ first }),
    });
    mockDb.patch.mockResolvedValue({});

    const result = await (completeRegistration as any)(mockCtx, { name: "Test User" });
    expect(result).toMatchObject({
      success: true,
      role: "citizen",
      profile: { name: "Test User", registrationCompleted: true },
    });
    expect(mockDb.patch).toHaveBeenCalledWith("user_123", { name: "Test User", registrationCompleted: true });
    expect(first).toHaveBeenCalledTimes(2);
  });

  it("Should reject unauthenticated requests", async () => {
    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue(undefined as any);

    await expect((completeRegistration as any)(mockCtx, { name: "Test" })).rejects.toThrow("Not authenticated");
  });

  it("Should reject blocked users", async () => {
    const authId = "auth_123";
    const user = { _id: "user_123", isBlocked: true };

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({ _id: authId } as any);
    mockDb.query.mockReturnValue({
      withIndex: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(user),
      }),
    });

    await expect((completeRegistration as any)(mockCtx, { name: "Test" })).rejects.toThrow("Account is blocked");
  });

  it("Should make duplicate completion idempotent for the same profile name", async () => {
    const authId = "auth_123";
    const user = {
      _id: "user_123",
      name: "Test",
      role: "citizen",
      registrationCompleted: true,
      isBlocked: false,
    };

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({ _id: authId } as any);
    mockDb.query.mockReturnValue({
      withIndex: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(user),
      }),
    });

    const result = await (completeRegistration as any)(mockCtx, { name: "Test" });
    expect(result).toMatchObject({ success: true, profile: user, role: "citizen" });
    expect(mockDb.patch).not.toHaveBeenCalled();
  });

  it("Should reject duplicate completion with a different name", async () => {
    const authId = "auth_123";
    const user = {
      _id: "user_123",
      name: "Existing",
      registrationCompleted: true,
      isBlocked: false,
    };

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({ _id: authId } as any);
    mockDb.query.mockReturnValue({
      withIndex: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(user),
      }),
    });

    await expect((completeRegistration as any)(mockCtx, { name: "Different" }))
      .rejects.toThrow("Registration already completed");
    expect(mockDb.patch).not.toHaveBeenCalled();
  });

  it("Should reject empty names", async () => {
    const authId = "auth_123";
    const user = { _id: "user_123", registrationCompleted: false };

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({ _id: authId } as any);
    mockDb.query.mockReturnValue({
      withIndex: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(user),
      }),
    });

    await expect((completeRegistration as any)(mockCtx, { name: "   " })).rejects.toThrow("Name cannot be empty");
  });

  it("Should not report completion when profile persistence fails", async () => {
    const authId = "auth_123";
    const user = {
      _id: "user_123",
      name: "",
      registrationCompleted: false,
      isBlocked: false,
    };

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({ _id: authId } as any);
    mockDb.query.mockReturnValue({
      withIndex: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(user),
      }),
    });
    mockDb.patch.mockRejectedValue(new Error("Persistence failed"));

    await expect((completeRegistration as any)(mockCtx, { name: "Test" }))
      .rejects.toThrow("Persistence failed");
    expect(mockDb.get).not.toHaveBeenCalled();
  });

  it("Should report incomplete and blocked profiles without granting access", async () => {
    const authId = "auth_123";
    const user = {
      _id: "user_123",
      registrationCompleted: false,
      isBlocked: true,
      role: "analyst",
      departmentId: "dept_1",
    };

    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({ _id: authId } as any);
    mockDb.query.mockReturnValue({
      withIndex: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(user),
      }),
    });

    const result = await (getRegistrationStatus as any)(mockCtx, {});
    expect(result).toMatchObject({
      authenticated: true,
      profileCreated: true,
      registrationCompleted: false,
      isBlocked: true,
      accountActive: false,
      role: "analyst",
      departmentId: "dept_1",
      permittedApplicationAccess: false,
    });
  });
});

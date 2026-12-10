import { beforeEach, describe, expect, it, vi } from "vitest";
import { authComponent } from "./auth";
import {
  computeHistoricalMatchScore,
  createHistoricalRelationship,
} from "./risk";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("Historical analogue matching", () => {
  it("uses project fields that exist and explains supported matching attributes", () => {
    const result = computeHistoricalMatchScore(
      {
        _id: "project_1",
        name: "Karnataka power transmission upgrade",
        description: "Regional grid work",
        location: { address: "Karnataka, India" },
        expectedEndDate: Date.parse("2026-10-01"),
      },
      {
        _id: "historical_1",
        infrastructureTypes: ["power_transmission"],
        content: "State: Karnataka\n",
        date: "10/2026",
        dateTimestamp: Date.parse("2026-10-01"),
      },
    );

    expect(result.matchScore).toBe(1);
    expect(result.matchStrength).toBe("strong");
    expect(result.matchingAttributes).toEqual([
      "infrastructureType",
      "state",
      "completionDate",
    ]);
  });

  it("does not match substrings or infer unavailable project attributes", () => {
    const result = computeHistoricalMatchScore(
      {
        _id: "project_1",
        name: "Trail restoration",
        description: "Park work",
        location: { address: "Karnataka, India" },
      },
      {
        _id: "historical_1",
        infrastructureTypes: ["railway"],
        content: "State: Karnataka\n",
        relatedCategories: ["social"],
        date: "10/2026",
      },
    );

    expect(result.matchScore).toBe(0);
    expect(result.matchingAttributes).toEqual([]);
  });

  it("rejects caller-supplied high confidence when server matching finds no overlap", async () => {
    vi.spyOn(authComponent, "safeGetAuthUser").mockResolvedValue({
      _id: "auth_user",
    } as never);
    const project = {
      _id: "project_1",
      ownerId: "auth_user",
      name: "Trail restoration",
      description: "Park work",
      location: { address: "Karnataka, India" },
    };
    const historical = {
      _id: "historical_1",
      title: "Railway station",
      infrastructureTypes: ["railway"],
      content: "State: Karnataka\n",
    };
    const db = {
      get: vi.fn((first: string, second?: string) =>
        second === "projects" || first === "project_1" ? project : historical,
      ),
      query: vi.fn((table: string) => {
        const builder: any = {
          withIndex: vi.fn(() => builder),
          filter: vi.fn(() => builder),
          first: vi.fn(async () =>
            table === "user"
              ? {
                  authId: "auth_user",
                  isBlocked: false,
                  registrationCompleted: true,
                }
              : null,
          ),
        };
        return builder;
      }),
      insert: vi.fn(),
    };

    await expect(
      (createHistoricalRelationship as any)(
        { db },
        {
          projectId: "project_1",
          historicalEvidenceId: "historical_1",
          matchScore: 1,
          matchStrength: "strong",
          matchingAttributes: ["infrastructureTypes", "state"],
          contributingFactors: [],
        },
      ),
    ).rejects.toThrow("minimum supported match threshold");
    expect(db.insert).not.toHaveBeenCalled();
  });
});

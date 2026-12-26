import { describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import {
  autoLinkHistoricalEvidenceAcrossProjects,
  autoLinkHistoricalEvidenceToProjects,
} from "./graph";

function makeAutoLinkContext(project: any, historicalEvidence: any[]) {
  const inserted: any[] = [];
  const ctx = {
    db: {
      get: vi.fn().mockResolvedValue(project),
      query: vi.fn((table: string) => {
        const builder: any = {
          withIndex: vi.fn(() => builder),
          filter: vi.fn(() => builder),
          collect: vi.fn(async () =>
            table === "historical_evidence" ? historicalEvidence : [],
          ),
          first: vi.fn(async () => null),
        };
        return builder;
      }),
      insert: vi.fn(async (_table: string, value: any) => {
        inserted.push(value);
        return "relationship_1";
      }),
    },
  };
  return { ctx, inserted };
}

describe("Historical evidence project linkage", () => {
  it("links only when infrastructure and explicit state evidence both match", async () => {
    const historicalEvidence = [
      {
        _id: "historical_1",
        infrastructureTypes: ["power_transmission"],
        content: "Project Name: Grid Upgrade\nState: Karnataka\n",
      },
    ];
    const { ctx, inserted } = makeAutoLinkContext(
      {
        _id: "project_1",
        name: "Karnataka transmission grid",
        description: "Regional power transmission",
        location: { lat: 15, lng: 76, address: "Karnataka, India" },
      },
      historicalEvidence,
    );

    const result = await (autoLinkHistoricalEvidenceToProjects as any)(ctx, {
      projectId: "project_1",
    });

    expect(result).toEqual({ linked: 1, skipped: 0 });
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      projectId: "project_1",
      targetId: "historical_1",
      evidenceRef: "historical_1",
      evidenceType: "inferred_relationship",
      confidence: 0.35,
    });
  });

  it("does not link on infrastructure substring matches or without explicit state", async () => {
    const { ctx, inserted } = makeAutoLinkContext(
      {
        _id: "project_1",
        name: "Trail restoration",
        description: "Park work",
        location: { lat: 15, lng: 76, address: "Karnataka, India" },
      },
      [
        {
          _id: "historical_1",
          infrastructureTypes: ["railway"],
          content: "Project Name: Railway Station\nState: Karnataka\n",
        },
        {
          _id: "historical_2",
          infrastructureTypes: ["road_highway"],
          content: "Project Name: Road upgrade\n",
        },
      ],
    );

    const result = await (autoLinkHistoricalEvidenceToProjects as any)(ctx, {
      projectId: "project_1",
    });

    expect(result).toEqual({ linked: 0, skipped: 0 });
    expect(inserted).toHaveLength(0);
  });

  it("processes projects in pages and schedules the next page", async () => {
    const page = {
      page: [{ _id: "project_1" }],
      isDone: false,
      continueCursor: "next_page",
    };
    const calls: string[] = [];
    const ctx = {
      runQuery: vi.fn().mockResolvedValue(page),
      runMutation: vi.fn(async () => {
        calls.push("link");
      }),
      scheduler: {
        runAfter: vi.fn(async () => {
          calls.push("schedule");
        }),
      },
    };

    const result = await (autoLinkHistoricalEvidenceAcrossProjects as any)(
      ctx,
      { cursor: null },
    );

    expect(result).toEqual({ processedProjects: 1, done: false });
    expect(calls).toEqual(["link", "schedule"]);
    expect(ctx.scheduler.runAfter).toHaveBeenCalledWith(
      0,
      internal.graph.autoLinkHistoricalEvidenceAcrossProjects,
      { cursor: "next_page" },
    );
  });
});

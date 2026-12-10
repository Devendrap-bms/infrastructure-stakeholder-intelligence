import { beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import {
  classifyFeedback,
  populateKnowledgeGraphFromFeedback,
} from "./citizen_feedback";

describe("Citizen feedback pipeline", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.stubEnv("ML_SERVICE_URL", "http://localhost:8000");
    vi.stubEnv("ML_SERVICE_API_KEY", "pipeline-test-key");
  });

  it("persists unclassified status through an internal mutation, not action database access", async () => {
    const feedback = {
      _id: "feedback_1",
      content: "A general concern",
      language: "en",
    };
    const runQuery = vi
      .fn()
      .mockResolvedValueOnce(feedback)
      .mockResolvedValueOnce(null);
    const runMutation = vi.fn().mockResolvedValue({ duplicate: false });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              language: "en",
              confidence: 0.95,
              script: "Latin",
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              results: [
                {
                  category: "unclassified",
                  confidence: 0.2,
                  method: "keyword",
                  isModelReady: false,
                },
              ],
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              results: [
                {
                  locations: [],
                  stakeholders: [],
                  infrastructureTypes: [],
                  dates: [],
                },
              ],
            }),
            { status: 200 },
          ),
        ),
    );

    const result = await (classifyFeedback as any)(
      { runQuery, runMutation },
      { feedbackId: feedback._id },
    );

    expect(result).toMatchObject({
      status: "success",
      category: "unclassified",
      method: "keyword",
    });
    expect(runMutation).toHaveBeenCalled();
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        feedbackId: feedback._id,
        detectedLanguage: "en",
        detectedScript: "Latin",
      }),
    );
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        feedbackId: feedback._id,
        category: "unclassified",
        method: "keyword",
        isModelReady: false,
      }),
    );
    expect(fetch).toHaveBeenCalledWith(
      "http://localhost:8000/classify",
      expect.objectContaining({
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer pipeline-test-key",
        },
      }),
    );
  });

  it("does not call ML service when the service key is missing", async () => {
    const feedback = {
      _id: "feedback_1",
      content: "A general concern",
      language: "en",
    };
    const runQuery = vi
      .fn()
      .mockResolvedValueOnce(feedback)
      .mockResolvedValueOnce(null);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("ML_SERVICE_API_KEY", "");

    await expect(
      (classifyFeedback as any)(
        { runQuery, runMutation: vi.fn() },
        { feedbackId: feedback._id },
      ),
    ).rejects.toThrow("ML_SERVICE_API_KEY not configured");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries transient language-detection 5xx responses before classifying", async () => {
    const feedback = {
      _id: "feedback_retry",
      content: "A road concern",
      language: "en",
    };
    const runQuery = vi
      .fn()
      .mockResolvedValueOnce(feedback)
      .mockResolvedValueOnce(null);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            language: "en",
            confidence: 0.95,
            script: "Latin",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                category: "technical",
                confidence: 0.8,
                method: "keyword",
                isModelReady: false,
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                locations: [],
                stakeholders: [],
                infrastructureTypes: ["road"],
                dates: [],
              },
            ],
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const runMutation = vi.fn().mockResolvedValue({ duplicate: false });

    await expect(
      (classifyFeedback as any)(
        { runQuery, runMutation },
        { feedbackId: feedback._id },
      ),
    ).resolves.toMatchObject({
      status: "success",
      category: "technical",
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("authenticates both classification and extraction requests", async () => {
    const feedback = {
      _id: "feedback_1",
      content: "Residents report a road concern.",
      language: "en",
    };
    const runQuery = vi
      .fn()
      .mockResolvedValueOnce(feedback)
      .mockResolvedValueOnce(null);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            language: "en",
            confidence: 0.95,
            script: "Latin",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                category: "technical",
                confidence: 0.8,
                method: "keyword",
                isModelReady: false,
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                locations: [],
                stakeholders: [],
                infrastructureTypes: ["road"],
                dates: [],
              },
            ],
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const runMutation = vi.fn().mockResolvedValue({ duplicate: false });

    await (classifyFeedback as any)(
      { runQuery, runMutation },
      { feedbackId: feedback._id },
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [, options] of fetchMock.mock.calls) {
      expect(options.headers.Authorization).toBe("Bearer pipeline-test-key");
    }
  });

  it("writes per-feedback graph provenance before scheduling risk generation", async () => {
    const feedback = [
      {
        _id: "feedback_1",
        content: "Residents near the river raised this concern.",
        entities: { locations: ["River"] },
      },
      {
        _id: "feedback_2",
        content: "A second report mentions the river.",
        entities: { locations: ["river"] },
      },
    ];
    const writes: Array<{ table: string; value: any }> = [];
    const queryBuilder = (table: string) => {
      const builder: any = {
        withIndex: vi.fn(() => builder),
        filter: vi.fn(() => builder),
        collect: vi.fn(async () =>
          table === "citizen_feedback" ? feedback : [],
        ),
        first: vi.fn(async () => null),
      };
      return builder;
    };
    const ctx = {
      db: {
        query: vi.fn((table: string) => queryBuilder(table)),
        insert: vi.fn(async (table: string, value: any) => {
          writes.push({ table, value });
          return `${table}_${writes.length}`;
        }),
      },
      scheduler: {
        runAfter: vi.fn(async () => {
          writes.push({ table: "scheduler", value: null });
        }),
      },
    };

    const result = await (populateKnowledgeGraphFromFeedback as any)(ctx, {
      projectId: "project_1",
    });

    expect(result).toMatchObject({
      entitiesCreated: 1,
      relationshipsCreated: 2,
      warnings: [],
    });
    const relationships = writes.filter(
      (write) => write.table === "graph_relationships",
    );
    expect(relationships.map((write) => write.value.evidenceRef)).toEqual([
      "feedback_1",
      "feedback_2",
    ]);
    expect(writes[writes.length - 1].table).toBe("scheduler");
    expect(ctx.scheduler.runAfter).toHaveBeenCalledWith(
      0,
      internal.citizen_feedback.generateRiskCandidatesFromFeedback,
      { projectId: "project_1" },
    );
  });
});

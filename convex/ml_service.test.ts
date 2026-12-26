import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  submitClassificationResultsHandlerForTests,
  writeClassificationResultsHandler,
} from "./ml_service";

// ─── Helpers ────────────────────────────────────────────────────────────────

const VALID_KEY = "test-ml-service-api-key-12345";

function makeRequest(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  const h = new Headers(headers);
  return new Request("https://test.convex.site/ml_service/classification-results", {
    method: "POST",
    headers: h,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function makeCtx(env: Record<string, string>, runMutationImpl?: (ref: unknown, args: unknown) => Promise<unknown>) {
  return {
    env,
    runMutation: runMutationImpl ?? vi.fn(),
  };
}

// Set the environment variable that the handler reads
function withEnv(value: string | undefined) {
  if (value === undefined) {
    delete process.env.ML_SERVICE_API_KEY;
  } else {
    process.env.ML_SERVICE_API_KEY = value;
  }
}

beforeEach(() => {
  withEnv(VALID_KEY);
});

// ─── Authentication tests ───────────────────────────────────────────────────

// Helper to add required fields
function withMethod(v: number) {
  return { method: "keyword", isModelReady: false, confidence: v };
}

describe("ML Service Authentication", () => {
  it("rejects a missing Authorization header with 401", async () => {
    const ctx = makeCtx({});
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest({ feedbackId: "x", ...withMethod(0.5), category: "social" }),
    );
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toMatch(/missing/i);
  });

  it("rejects a malformed Authorization header (no Bearer prefix) with 401", async () => {
    const ctx = makeCtx({});
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "x", ...withMethod(0.5), category: "social" },
        { Authorization: "Token abc123" },
      ),
    );
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toMatch(/malformed/i);
  });

  it("rejects an empty Bearer token with 401", async () => {
    const ctx = makeCtx({});
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "x", ...withMethod(0.5), category: "social" },
        { Authorization: "Bearer " },
      ),
    );
    expect(res.status).toBe(401);
  });

  it("rejects an invalid API key with 401", async () => {
    const ctx = makeCtx({});
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "x", ...withMethod(0.5), category: "social" },
        { Authorization: "Bearer wrong-key" },
      ),
    );
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toMatch(/invalid/i);
  });

  it("returns 503 when the server-side key is not configured", async () => {
    withEnv(undefined);
    const ctx = makeCtx({});
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "x", ...withMethod(0.5), category: "social" },
        { Authorization: "Bearer anything" },
      ),
    );
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).toMatch(/unavailable/i);
  });

  it("does not leak the configured API key in error responses", async () => {
    const ctx = makeCtx({});
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "x", ...withMethod(0.5), category: "social" },
        { Authorization: "Bearer wrong" },
      ),
    );
    const text = await res.text();
    expect(text).not.toContain(VALID_KEY);
  });

  it("accepts a valid Bearer key and reaches payload validation", async () => {
    const runMutation = vi.fn().mockResolvedValue({ duplicate: false, feedbackId: "fb1" });
    const ctx = makeCtx({}, runMutation);
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "fb1", ...withMethod(0.75), category: "social" },
        { Authorization: `Bearer ${VALID_KEY}` },
      ),
    );
    expect(res.status).toBe(200);
    expect(runMutation).toHaveBeenCalledOnce();
  });
});

// ─── Payload validation tests ───────────────────────────────────────────────

describe("ML Service Payload Validation", () => {
  const authHeaders = { Authorization: `Bearer ${VALID_KEY}` };
  const validPayload = {
    feedbackId: "fb1",
    category: "environmental",
    confidence: 0.85,
    method: "keyword",
    isModelReady: false,
    entities: { locations: ["Chennai"] },
  };

  function expectStatus(status: number) {
    return async (body: unknown) => {
      const ctx = makeCtx({});
      const res = await submitClassificationResultsHandlerForTests(
        ctx as never,
        makeRequest(body, authHeaders),
      );
      expect(res.status).toBe(status);
      return res;
    };
  }

  it("rejects invalid JSON with 400", async () => {
    const ctx = makeCtx({});
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest("not json at all", authHeaders),
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/json/i);
  });

  it("rejects a JSON array body with 400", async () => {
    const res = await expectStatus(400)([validPayload]);
    expect(res.status).toBe(400);
  });

  it("rejects a missing feedbackId with 400", async () => {
    const res = await expectStatus(400)({ category: "social", confidence: 0.5 });
    const json = await res.json();
    expect(json.details).toMatch(/feedbackId/i);
  });

  it("rejects an empty feedbackId with 400", async () => {
    await expectStatus(400)({ feedbackId: "", category: "social", confidence: 0.5 });
  });

  it("rejects a non-string feedbackId with 400", async () => {
    await expectStatus(400)({ feedbackId: 123, category: "social", confidence: 0.5 });
  });

  it("rejects an invalid category with 400", async () => {
    const res = await expectStatus(400)({
      feedbackId: "fb1",
      category: "political",
      ...withMethod(0.5),
    });
    const json = await res.json();
    expect(json.details).toMatch(/category/i);
  });

  it("accepts all five permitted categories", async () => {
    for (const category of [
      "environmental",
      "social",
      "technical",
      "financial",
      "legal",
    ]) {
      const runMutation = vi.fn().mockResolvedValue({ duplicate: false, feedbackId: "fb1" });
      const ctx = makeCtx({}, runMutation);
      const res = await submitClassificationResultsHandlerForTests(
        ctx as never,
        makeRequest({ feedbackId: "fb1", category, ...withMethod(0.5) }, authHeaders),
      );
      expect(res.status).toBe(200);
    }
  });

  it("rejects a missing confidence with 400", async () => {
    await expectStatus(400)({ feedbackId: "fb1", category: "social", method: "keyword", isModelReady: false });
  });

  it("rejects confidence below 0 with 400", async () => {
    await expectStatus(400)({ feedbackId: "fb1", category: "social", confidence: -0.01 });
  });

  it("rejects confidence above 1 with 400", async () => {
    await expectStatus(400)({ feedbackId: "fb1", category: "social", confidence: 1.01 });
  });

  it("rejects non-numeric confidence with 400", async () => {
    await expectStatus(400)({ feedbackId: "fb1", category: "social", confidence: "high" });
  });

  it("rejects non-finite confidence (NaN/Infinity) with 400", async () => {
    const ctx = makeCtx({});
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "fb1", category: "social", confidence: "NaN" },
        authHeaders,
      ),
    );
    expect(res.status).toBe(400);
  });

  it("accepts confidence at boundaries 0 and 1", async () => {
    for (const confidence of [0, 1]) {
      const runMutation = vi.fn().mockResolvedValue({ duplicate: false, feedbackId: "fb1" });
      const ctx = makeCtx({}, runMutation);
      const res = await submitClassificationResultsHandlerForTests(
        ctx as never,
        makeRequest({ feedbackId: "fb1", category: "social", ...withMethod(confidence) }, authHeaders),
      );
      expect(res.status).toBe(200);
    }
  });

  it("rejects unknown top-level fields with 400", async () => {
    const res = await expectStatus(400)({
      ...validPayload,
      attackerField: "value",
    });
    const json = await res.json();
    expect(json.details).toMatch(/attackerField/);
  });

  it("rejects unknown entity fields with 400", async () => {
    const res = await expectStatus(400)({
      ...validPayload,
      entities: { injected: ["x"] },
    });
    const json = await res.json();
    expect(json.details).toMatch(/injected/);
  });

  it("rejects non-array entity field values with 400", async () => {
    await expectStatus(400)({
      ...validPayload,
      entities: { locations: "Chennai" },
    });
  });

  it("rejects entity arrays containing non-strings with 400", async () => {
    await expectStatus(400)({
      ...validPayload,
      entities: { locations: [123] },
    });
  });

  it("rejects entity arrays exceeding 100 items with 400", async () => {
    await expectStatus(400)({
      ...validPayload,
      entities: { locations: Array.from({ length: 101 }, (_, i) => `loc-${i}`) },
    });
  });

  it("accepts a payload with no entities field", async () => {
    const runMutation = vi.fn().mockResolvedValue({ duplicate: false, feedbackId: "fb1" });
    const ctx = makeCtx({}, runMutation);
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest({ feedbackId: "fb1", category: "social", ...withMethod(0.5) }, authHeaders),
    );
    expect(res.status).toBe(200);
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ entities: undefined }),
    );
  });

  it("accepts all permitted entity fields", async () => {
    const runMutation = vi.fn().mockResolvedValue({ duplicate: false, feedbackId: "fb1" });
    const ctx = makeCtx({}, runMutation);
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        {
          feedbackId: "fb1",
          category: "social",
          ...withMethod(0.5),
          entities: {
            locations: ["a"],
            stakeholders: ["b"],
            infrastructureTypes: ["c"],
            dates: ["2026-01-01"],
          },
        },
        authHeaders,
      ),
    );
    expect(res.status).toBe(200);
  });
});

// ─── Mutation behaviour tests ───────────────────────────────────────────────

describe("ML Service Write-Back Mutation", () => {
  const baseArgs = {
    feedbackId: "fb1",
    category: "environmental" as const,
    confidence: 0.85,
    method: "keyword" as const,
    isModelReady: false,
    entities: { locations: ["Chennai"] },
  };

  function makeMutationCtx(opts: {
    feedback?: Record<string, unknown> | null;
    existing?: Record<string, unknown> | null;
  }) {
    const inserted: unknown[] = [];
    const patched: Array<{ id: unknown; patch: unknown }> = [];
    const ctx = {
      db: {
        get: vi.fn().mockResolvedValue(
          opts.feedback === null ? null : (opts.feedback ?? { projectId: "p1" }),
        ),
        insert: vi.fn((_table: string, doc: unknown) => {
          inserted.push(doc);
          return "new-id";
        }),
        patch: vi.fn((id: unknown, patch: unknown) => {
          patched.push({ id, patch });
        }),
        query: vi.fn().mockReturnValue({
          withIndex: vi.fn().mockReturnValue({
            first: vi.fn().mockResolvedValue(opts.existing ?? null),
          }),
        }),
      },
      scheduler: {
        runAfter: vi.fn().mockResolvedValue(undefined),
      },
    };
    return { ctx, inserted, patched };
  }

  it("returns duplicate=true and does not patch when identical results exist", async () => {
    const { ctx, inserted, patched } = makeMutationCtx({
      existing: {
        _id: "rec1",
        category: baseArgs.category,
        confidence: baseArgs.confidence,
        method: baseArgs.method,
        isModelReady: baseArgs.isModelReady,
        entities: baseArgs.entities,
      },
    });
    const result = await writeClassificationResultsHandler(ctx as never, baseArgs as never);
    expect(result).toEqual({ duplicate: true, feedbackId: "fb1" });
    expect(inserted).toHaveLength(0);
    expect(patched).toHaveLength(0);
  });

  it("updates in place (no duplicate row) when results differ", async () => {
    const { ctx, inserted, patched } = makeMutationCtx({
      existing: {
        _id: "rec1",
        category: "social",
        confidence: 0.3,
        method: "keyword",
        isModelReady: false,
        entities: {},
      },
    });
    const result = await writeClassificationResultsHandler(ctx as never, baseArgs as never);
    expect(result.duplicate).toBe(false);
    expect(inserted).toHaveLength(0);
    // Two patches: the existing classification record + the feedback document
    expect(patched).toHaveLength(2);
    const recordPatch = patched.find((p) => p.id === "rec1");
    expect(recordPatch).toBeDefined();
    expect((recordPatch!.patch as { category: string }).category).toBe("environmental");
  });

  it("inserts a new record when none exists and marks feedback completed", async () => {
    const { ctx, inserted, patched } = makeMutationCtx({});
    const result = await writeClassificationResultsHandler(ctx as never, baseArgs as never);
    expect(result.duplicate).toBe(false);
    expect(inserted).toHaveLength(1);
    expect(patched).toHaveLength(1);
    const feedbackPatch = patched[0].patch as Record<string, unknown>;
    expect(feedbackPatch.classificationStatus).toBe("completed");
    expect(feedbackPatch.entitiesStatus).toBe("completed");
    expect(feedbackPatch.processingStatus).toBe("completed");
    expect(feedbackPatch.category).toBe("environmental");
  });

  it("throws 'Feedback not found' when the feedback does not exist", async () => {
    const { ctx } = makeMutationCtx({ feedback: null });
    await expect(
      writeClassificationResultsHandler(ctx as never, baseArgs as never),
    ).rejects.toThrow(/not found/i);
  });
});

// ─── HTTP response mapping tests ────────────────────────────────────────────

describe("ML Service HTTP Response Mapping", () => {
  const authHeaders = { Authorization: `Bearer ${VALID_KEY}` };

  it("returns 200 with status=success on successful write-back", async () => {
    const runMutation = vi.fn().mockResolvedValue({ duplicate: false, feedbackId: "fb1" });
    const ctx = makeCtx({}, runMutation);
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "fb1", category: "social", ...withMethod(0.5) },
        authHeaders,
      ),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("success");
    expect(json.feedbackId).toBe("fb1");
  });

  it("returns 200 with status=duplicate on a retried identical request", async () => {
    const runMutation = vi.fn().mockResolvedValue({ duplicate: true, feedbackId: "fb1" });
    const ctx = makeCtx({}, runMutation);
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "fb1", category: "social", ...withMethod(0.5) },
        authHeaders,
      ),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("duplicate");
  });

  it("returns 404 when the feedback does not exist", async () => {
    const runMutation = vi.fn().mockRejectedValue(new Error("Feedback not found"));
    const ctx = makeCtx({}, runMutation);
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "nope", category: "social", ...withMethod(0.5) },
        authHeaders,
      ),
    );
    expect(res.status).toBe(404);
  });

  it("returns 500 without internals when the mutation fails unexpectedly", async () => {
    const runMutation = vi.fn().mockRejectedValue(new Error("internal db failure"));
    const ctx = makeCtx({}, runMutation);
    const res = await submitClassificationResultsHandlerForTests(
      ctx as never,
      makeRequest(
        { feedbackId: "fb1", category: "social", ...withMethod(0.5) },
        authHeaders,
      ),
    );
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain("internal db failure");
  });
});

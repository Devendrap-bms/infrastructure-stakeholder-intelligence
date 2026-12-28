import { v } from "convex/values";
import { httpAction, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";

// Trusted ML service write-back endpoint (Task 15.6C.2, Option A).
// Authenticated with a server-side API key via `Authorization: Bearer <key>`.
// The key is stored only in Convex server environment variables (ML_SERVICE_API_KEY)
// and is never sent to the browser or logged.

const CLASSIFICATION_CATEGORIES = [
  "environmental",
  "social",
  "technical",
  "financial",
  "legal",
  "unclassified",
] as const;

const ENTITY_FIELDS = [
  "locations",
  "stakeholders",
  "infrastructureTypes",
  "dates",
] as const;

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    // Still consume a comparison to keep timing roughly uniform for length mismatch
    let dummy = 0;
    for (let i = 0; i < b.length; i++) dummy |= b.charCodeAt(i);
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonError(status: number, error: string, details?: string) {
  return new Response(
    JSON.stringify(details ? { error, details } : { error }),
    {
      status,
      headers: { "Content-Type": "application/json" },
    },
  );
}

function jsonOk(body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

async function handleClassificationSubmission(ctx: any, request: Request): Promise<Response> {
  // ── 1. Authenticate ───────────────────────────────────────────────────────
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    return jsonError(401, "Missing Authorization header");
  }

  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer" || parts[1].length === 0) {
    return jsonError(
      401,
      "Malformed Authorization header",
      "Expected format: 'Bearer <token>'",
    );
  }

  const expectedKey = process.env.ML_SERVICE_API_KEY;
  if (!expectedKey) {
    // Server misconfiguration - do not reveal whether the supplied key was right
    return jsonError(
      503,
      "Service unavailable",
      "ML service authentication is not configured",
    );
  }

  if (!timingSafeEqual(parts[1], expectedKey)) {
    return jsonError(401, "Invalid API key");
  }

  // ── 2. Parse payload ─────────────────────────────────────────────────────
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }

  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return jsonError(400, "Request body must be a JSON object");
  }

  const payload = body as Record<string, unknown>;

  // feedbackId: required string. Convex IDs are base62-ish opaque strings;
  // exact existence is validated by the mutation (avoids leaking ID format).
  if (typeof payload.feedbackId !== "string" || payload.feedbackId.length === 0) {
    return jsonError(400, "Invalid payload", "feedbackId must be a non-empty string");
  }

  // category: required, must be one of the permitted classification categories
  if (
    typeof payload.category !== "string" ||
    !CLASSIFICATION_CATEGORIES.includes(
      payload.category as (typeof CLASSIFICATION_CATEGORIES)[number],
    )
  ) {
    return jsonError(
      400,
      "Invalid payload",
      "category must be one of: environmental, social, technical, financial, legal, unclassified",
    );
  }

  // confidence: required number in [0, 1]
  if (
    typeof payload.confidence !== "number" ||
    !Number.isFinite(payload.confidence) ||
    payload.confidence < 0 ||
    payload.confidence > 1
  ) {
    return jsonError(400, "Invalid payload", "confidence must be a number between 0 and 1");
  }

  // method: required, must be "keyword" or "ml_model"
  const validMethods = ["keyword", "ml_model"] as const;
  if (typeof payload.method !== "string" || !validMethods.includes(payload.method as typeof validMethods[number])) {
    return jsonError(400, "Invalid payload", "method must be 'keyword' or 'ml_model'");
  }

  // isModelReady: required boolean
  if (typeof payload.isModelReady !== "boolean") {
    return jsonError(400, "Invalid payload", "isModelReady must be a boolean");
  }

  // entities: optional object with only permitted array-of-string fields
  let entities: Record<string, string[]> | undefined;
  if (payload.entities !== undefined && payload.entities !== null) {
    if (typeof payload.entities !== "object" || Array.isArray(payload.entities)) {
      return jsonError(400, "Invalid payload", "entities must be an object");
    }
    const rawEntities = payload.entities as Record<string, unknown>;
    entities = {};
    for (const [key, value] of Object.entries(rawEntities)) {
      if (!ENTITY_FIELDS.includes(key as (typeof ENTITY_FIELDS)[number])) {
        return jsonError(
          400,
          "Invalid payload",
          `entities contains unknown field '${key}'`,
        );
      }
      if (!Array.isArray(value)) {
        return jsonError(
          400,
          "Invalid payload",
          `entities.${key} must be an array of strings`,
        );
      }
      if (!value.every((item) => typeof item === "string")) {
        return jsonError(
          400,
          "Invalid payload",
          `entities.${key} must contain only strings`,
        );
      }
      // Bound entity list size to keep storage predictable on Convex Free
      if (value.length > 100) {
        return jsonError(
          400,
          "Invalid payload",
          `entities.${key} exceeds maximum of 100 items`,
        );
      }
      entities[key] = value as string[];
    }
  }

  // Reject unknown top-level fields (permitted fields only)
  const permittedTopLevel = new Set(["feedbackId", "category", "confidence", "method", "isModelReady", "entities"]);
  for (const key of Object.keys(payload)) {
    if (!permittedTopLevel.has(key)) {
      return jsonError(
        400,
        "Invalid payload",
        `Unknown field '${key}' is not permitted`,
      );
    }
  }

  // ── 3. Delegate to internal mutation ─────────────────────────────────────
  try {
    const result = await ctx.runMutation(internal.ml_service.writeClassificationResults, {
      feedbackId: payload.feedbackId,
      category: payload.category as (typeof CLASSIFICATION_CATEGORIES)[number],
      confidence: payload.confidence,
      method: payload.method as "keyword" | "ml_model",
      isModelReady: payload.isModelReady as boolean,
      entities,
    });

    if (result.duplicate) {
      return jsonOk({
        status: "duplicate",
        feedbackId: result.feedbackId,
        message: "Classification results already recorded for this feedback",
      });
    }

    return jsonOk({
      status: "success",
      feedbackId: result.feedbackId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    // Never log API keys or feedback content; only echo the safe error kind
    if (message.includes("not found")) {
      return jsonError(404, "Feedback not found");
    }
    return jsonError(500, "Failed to record classification results");
  }
}

export const submitClassificationResultsHandler = httpAction(handleClassificationSubmission);
export { handleClassificationSubmission as submitClassificationResultsHandlerForTests };

async function handleWriteClassificationResults(ctx: any, args: {
  feedbackId: string;
  category: string;
  confidence: number;
  method: "keyword" | "ml_model";
  isModelReady: boolean;
  entities?: Record<string, string[]>;
  concernCategory?: string;
  concerns?: string[];
  urgency?: string;
  modelVersion?: string;
}): Promise<{ duplicate: boolean; feedbackId: string }> {
  // Resolve feedback by ID; invalid Convex ID format throws, missing throws "not found"
  const feedback = await ctx.db.get(args.feedbackId as never);
  if (!feedback) {
    throw new Error("Feedback not found");
  }
  // Guard: must be a citizen_feedback document
  if ((feedback as { projectId?: unknown }).projectId === undefined) {
    throw new Error("Feedback not found");
  }

  // ── Idempotency: has this feedback already been classified? ────────────
  const existing = await ctx.db
    .query("ml_classification_results")
    .withIndex("by_feedback_id", (q: { eq: (key: string, value: string) => unknown }) =>
      q.eq("feedbackId", args.feedbackId),
    )
    .first();

  if (existing) {
    // Verify the stored classification is identical; if identical, return duplicate.
    // If different (e.g. re-run produced new results), update in place - one
    // classification result per feedback, no duplicates.
    const sameCategory = existing.category === args.category;
    const sameConfidence = Math.abs(existing.confidence - args.confidence) < 1e-9;
    const sameEntities = JSON.stringify(existing.entities ?? {}) === JSON.stringify(args.entities ?? {});
    const sameMethod = existing.method === args.method;
    const sameIsModelReady = existing.isModelReady === args.isModelReady;
    if (sameCategory && sameConfidence && sameEntities && sameMethod && sameIsModelReady) {
      return { duplicate: true, feedbackId: args.feedbackId };
    }
    await ctx.db.patch(existing._id, {
      category: args.category,
      confidence: args.confidence,
      method: args.method,
      isModelReady: args.isModelReady,
      entities: args.entities,
      recordedAt: Date.now(),
    });
  } else {
    await ctx.db.insert("ml_classification_results", {
      feedbackId: args.feedbackId,
      category: args.category,
      confidence: args.confidence,
      method: args.method,
      isModelReady: args.isModelReady,
      entities: args.entities,
      recordedAt: Date.now(),
    });
  }

  const feedbackRecord = await ctx.db.get(args.feedbackId as never);
  if (!feedbackRecord) {
    throw new Error("Feedback not found for classification write-back");
  }
  const projectId = (feedbackRecord as any).projectId;

  await ctx.db.patch(args.feedbackId as never, {
    category: args.category,
    confidence: args.confidence,
    entities: args.entities,
    ...(args.concernCategory !== undefined ? { concernCategory: args.concernCategory } : {}),
    ...(args.concerns !== undefined ? { concerns: args.concerns } : {}),
    ...(args.urgency !== undefined ? { urgency: args.urgency } : {}),
    ...(args.modelVersion !== undefined ? { modelVersion: args.modelVersion } : {}),
    classificationStatus: "completed",
    entitiesStatus: "completed",
    processingStatus: "completed",
    processingError: undefined,
  });

  // Graph population must complete before risk candidates are generated.
  if (projectId) {
    await ctx.scheduler.runAfter(
      0,
      internal.citizen_feedback.populateKnowledgeGraphFromFeedback,
      { projectId },
    );
  } else {
    throw new Error("Cannot schedule feedback processing without a project");
  }

  return { duplicate: false, feedbackId: args.feedbackId };
}

export const writeClassificationResults = internalMutation({
  args: {
    feedbackId: v.string(),
    category: v.union(
      v.literal("environmental"),
      v.literal("social"),
      v.literal("technical"),
      v.literal("financial"),
      v.literal("legal"),
      v.literal("unclassified"),
    ),
    confidence: v.number(),
    method: v.union(v.literal("keyword"), v.literal("ml_model")),
    isModelReady: v.boolean(),
    entities: v.optional(
      v.object({
        locations: v.optional(v.array(v.string())),
        stakeholders: v.optional(v.array(v.string())),
        infrastructureTypes: v.optional(v.array(v.string())),
        dates: v.optional(v.array(v.string())),
      }),
    ),
    concernCategory: v.optional(v.string()),
    concerns: v.optional(v.array(v.string())),
    urgency: v.optional(v.string()),
    modelVersion: v.optional(v.string()),
  },
  handler: handleWriteClassificationResults,
});

// Named export for tests that need to call the handler directly
export { handleWriteClassificationResults as writeClassificationResultsHandler };
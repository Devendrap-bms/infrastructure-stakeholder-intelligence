/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as citizen_feedback from "../citizen_feedback.js";
import type * as citizen_qa from "../citizen_qa.js";
import type * as cron from "../cron.js";
import type * as document_kb_integration from "../document_kb_integration.js";
import type * as documents from "../documents.js";
import type * as graph from "../graph.js";
import type * as health from "../health.js";
import type * as historicalEvidence from "../historicalEvidence.js";
import type * as http from "../http.js";
import type * as ml_service from "../ml_service.js";
import type * as prioritization from "../prioritization.js";
import type * as prioritization_helpers from "../prioritization_helpers.js";
import type * as projects from "../projects.js";
import type * as risk from "../risk.js";
import type * as riskInternal from "../riskInternal.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  citizen_feedback: typeof citizen_feedback;
  citizen_qa: typeof citizen_qa;
  cron: typeof cron;
  document_kb_integration: typeof document_kb_integration;
  documents: typeof documents;
  graph: typeof graph;
  health: typeof health;
  historicalEvidence: typeof historicalEvidence;
  http: typeof http;
  ml_service: typeof ml_service;
  prioritization: typeof prioritization;
  prioritization_helpers: typeof prioritization_helpers;
  projects: typeof projects;
  risk: typeof risk;
  riskInternal: typeof riskInternal;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
};

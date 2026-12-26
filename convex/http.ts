import { httpRouter } from "convex/server";
import { authComponent, createAuth } from "./auth";
import { submitClassificationResultsHandler } from "./ml_service";
import { ingestPaimanaHistoricalEvidenceHandler } from "./historicalEvidence";
import { extractEntitiesHandler } from "./documents";

const http = httpRouter();

authComponent.registerRoutes(http, createAuth);

// Trusted ML service write-back endpoint (Task 15.6C.2)
// Authenticated via Authorization: Bearer <ML_SERVICE_API_KEY>
http.route({
  path: "/ml_service/classification-results",
  method: "POST",
  handler: submitClassificationResultsHandler,
});

// PAIMANA historical evidence ingestion endpoint
// Authenticated via Authorization: Bearer <PAIMANA_INGESTION_API_KEY>
http.route({
  path: "/historical_evidence/paimana_ingest",
  method: "POST",
  handler: ingestPaimanaHistoricalEvidenceHandler,
});

// Document entity extraction HTTP endpoint
// Authenticated via session or ML service API key
http.route({
  path: "/documents/:documentId/extract-entities",
  method: "POST",
  handler: extractEntitiesHandler,
});

export default http;

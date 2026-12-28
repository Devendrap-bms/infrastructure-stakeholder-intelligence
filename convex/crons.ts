import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// INT-01A: Automatic classification trigger for citizen feedback
crons.interval(
  "classify-pending-feedback",
  { minutes: 5 },
  internal.citizen_feedback.classifyPendingFeedback,
);

// INT-01B: Automatic document processing trigger
crons.interval(
  "process-pending-documents",
  { minutes: 5 },
  internal.document_processing_worker.processPendingDocuments,
);

export default crons;

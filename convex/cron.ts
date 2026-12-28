import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

// INT-01A: Automatic classification trigger for citizen feedback
// Scans for feedback with "pending" classification status every 5 minutes
// and triggers the ML classification pipeline

export const cron = cronJobs();

cron.interval("classify-pending-feedback", { minutes: 5 }, internal.citizen_feedback.classifyPendingFeedback);

// INT-01B: Automatic document processing trigger
// Scans for pending documents every 5 minutes and triggers text extraction via ML service
cron.interval("process-pending-documents", { minutes: 5 }, internal.document_processing_worker.processPendingDocuments);
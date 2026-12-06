import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

// INT-01A: Automatic classification trigger for citizen feedback
// Scans for feedback with "pending" classification status every 5 minutes
// and triggers the ML classification pipeline

export const cron = cronJobs();

cron.interval("classify-pending-feedback", { minutes: 5 }, internal.citizen_feedback.classifyPendingFeedback);
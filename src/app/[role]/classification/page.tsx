"use client";

import { AuthGate } from "@/components/app/auth-gate";
import { FeedbackQueueView } from "@/components/official/feedback-queue-view";

export default function Page() {
  return (
    <AuthGate allow={["analyst", "admin"]}>
      <FeedbackQueueView mode="classification" />
    </AuthGate>
  );
}
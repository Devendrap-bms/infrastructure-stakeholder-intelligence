"use client";

import { AuthGate } from "@/components/app/auth-gate";
import { AuditLogsView } from "@/components/official/audit-logs-view";

export default function Page() {
  return (
    <AuthGate allow={["admin"]}>
      <AuditLogsView />
    </AuthGate>
  );
}
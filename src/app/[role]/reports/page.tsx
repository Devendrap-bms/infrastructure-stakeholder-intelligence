"use client";

import { AuthGate } from "@/components/app/auth-gate";
import { ReportsView } from "@/components/official/reports-view";

export default function Page() {
  return (
    <AuthGate allow={["department_admin", "admin"]}>
      <ReportsView />
    </AuthGate>
  );
}
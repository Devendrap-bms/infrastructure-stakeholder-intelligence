"use client";

import { AuthGate } from "@/components/app/auth-gate";
import { AssignmentsView } from "@/components/official/assignments-view";

export default function Page() {
  return (
    <AuthGate allow={["department_admin"]}>
      <AssignmentsView />
    </AuthGate>
  );
}
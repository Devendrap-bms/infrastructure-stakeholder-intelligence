"use client";

import { AuthGate } from "@/components/app/auth-gate";
import { DepartmentsView } from "@/components/official/departments-view";

export default function Page() {
  return (
    <AuthGate allow={["admin", "department_admin"]}>
      <DepartmentsView />
    </AuthGate>
  );
}
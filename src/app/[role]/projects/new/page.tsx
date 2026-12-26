"use client";

import { AuthGate } from "@/components/app/auth-gate";
import { ProjectFormView } from "@/components/official/project-form-view";

export default function Page() {
  return (
    <AuthGate allow={["project_manager", "admin"]}>
      <ProjectFormView mode="create" />
    </AuthGate>
  );
}
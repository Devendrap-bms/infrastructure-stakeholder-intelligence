"use client";

import { AuthGate } from "@/components/app/auth-gate";
import { UsersView } from "@/components/official/users-view";

export default function Page() {
  return (
    <AuthGate allow={["admin"]}>
      <UsersView />
    </AuthGate>
  );
}
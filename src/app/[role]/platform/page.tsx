"use client";

import { AuthGate } from "@/components/app/auth-gate";
import { PlatformView } from "@/components/official/platform-view";

export default function Page() {
  return (
    <AuthGate allow={["admin"]}>
      <PlatformView />
    </AuthGate>
  );
}
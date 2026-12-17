"use client";

import type { ReactNode } from "react";
import { AppShell } from "@/components/app/app-shell";
import { OFFICIAL_ROLES } from "@/lib/nav";

// Default export is kept: src/app/projects/layout.tsx imports it.
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <AppShell allow={OFFICIAL_ROLES}>{children}</AppShell>;
}
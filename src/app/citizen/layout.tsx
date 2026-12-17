"use client";

import type { ReactNode } from "react";
import { AppShell } from "@/components/app/app-shell";

export default function Layout({ children }: { children: ReactNode }) {
  return <AppShell allow={["citizen"]}>{children}</AppShell>;
}
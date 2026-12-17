import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app/app-shell";
import { roleForSlug } from "@/lib/nav";

// One area per official role: /project-manager, /department-admin, /analyst, /admin.
// Anything else (including /citizen, which has its own pages) is not found here.
export default async function RoleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ role: string }>;
}) {
  const { role } = await params;
  const appRole = roleForSlug(role);
  if (!appRole || appRole === "citizen") notFound();
  return <AppShell allow={[appRole]}>{children}</AppShell>;
}
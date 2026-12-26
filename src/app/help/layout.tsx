import type { ReactNode } from "react";
import { PublicShell } from "@/components/app/public-header";

export default function HelpLayout({ children }: { children: ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}
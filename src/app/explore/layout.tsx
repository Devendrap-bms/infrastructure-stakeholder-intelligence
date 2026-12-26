import type { ReactNode } from "react";
import { PublicShell } from "@/components/app/public-header";

export default function ExploreLayout({ children }: { children: ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}